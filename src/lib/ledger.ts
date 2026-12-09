import prisma from "@/lib/prisma";
import type { AccountType, PaymentMethod, Prisma } from "@prisma/client";
import type { Actor } from "@/lib/ownership";
import { stampCreate } from "@/lib/ownership";

/**
 * Double-entry posting service (server-only). Every money document posts a balanced,
 * POSTED journal entry that points back to its source (sourceType + sourceId), so any
 * ledger line can be traced to the invoice / payment / refund and the user who made it.
 *
 * Call these INSIDE the same prisma.$transaction that writes the source document, passing
 * the transaction client, so the document and its journal are saved together or not at all.
 *
 * Posting rules
 *   Invoice issued   Dr Fees Receivable (total)  Dr Fee Discounts (discount)  Cr Fee Income (subtotal)
 *   Payment received Dr Cash / Bank / Mobile Money (by method)                 Cr Fees Receivable
 *     (no invoice)   Dr Cash / Bank / Mobile Money                             Cr Fees Received in Advance
 *   Refund paid      Dr Fees Receivable (Fees in Advance if unallocated)       Cr Cash / Bank / Mobile Money
 *   Overpayment      reclassifyOverpayments(): Dr Fees Receivable              Cr Fees Received in Advance
 *   Cancel/reverse   reverseSource(): a mirror entry with debits and credits swapped
 */
type Db = Prisma.TransactionClient | typeof prisma;

export type SystemKey =
  | "CASH" | "BANK" | "MOBILE_MONEY" | "FEES_RECEIVABLE" | "PETTY_CASH"
  | "FEES_IN_ADVANCE" | "ACCOUNTS_PAYABLE" | "RETAINED_EARNINGS"
  | "FEE_INCOME" | "OTHER_INCOME" | "FEE_DISCOUNTS" | "GENERAL_EXPENSES"
  | "SALARIES_EXPENSE" | "EMPLOYER_STATUTORY_EXPENSE" | "PAYE_PAYABLE" | "NSSF_PAYABLE" | "SHA_PAYABLE"
  | "HOUSING_LEVY_PAYABLE" | "OTHER_DEDUCTIONS_PAYABLE" | "NET_PAY_PAYABLE";

/** Default chart of accounts created for a school the first time anything posts. */
export const DEFAULT_ACCOUNTS: { systemKey: SystemKey; accountCode: string; accountName: string; accountType: AccountType }[] = [
  { systemKey: "CASH", accountCode: "1000", accountName: "Cash on Hand", accountType: "ASSET" },
  { systemKey: "PETTY_CASH", accountCode: "1005", accountName: "Petty Cash", accountType: "ASSET" },
  { systemKey: "BANK", accountCode: "1010", accountName: "Bank", accountType: "ASSET" },
  { systemKey: "MOBILE_MONEY", accountCode: "1020", accountName: "Mobile Money (M-Pesa)", accountType: "ASSET" },
  { systemKey: "FEES_RECEIVABLE", accountCode: "1100", accountName: "Fees Receivable", accountType: "ASSET" },
  { systemKey: "ACCOUNTS_PAYABLE", accountCode: "2000", accountName: "Accounts Payable", accountType: "LIABILITY" },
  { systemKey: "FEES_IN_ADVANCE", accountCode: "2100", accountName: "Fees Received in Advance", accountType: "LIABILITY" },
  { systemKey: "PAYE_PAYABLE", accountCode: "2200", accountName: "PAYE Payable (KRA)", accountType: "LIABILITY" },
  { systemKey: "NSSF_PAYABLE", accountCode: "2210", accountName: "NSSF Payable", accountType: "LIABILITY" },
  { systemKey: "SHA_PAYABLE", accountCode: "2220", accountName: "SHA Payable", accountType: "LIABILITY" },
  { systemKey: "HOUSING_LEVY_PAYABLE", accountCode: "2230", accountName: "Housing Levy Payable", accountType: "LIABILITY" },
  { systemKey: "OTHER_DEDUCTIONS_PAYABLE", accountCode: "2240", accountName: "Other Payroll Deductions Payable", accountType: "LIABILITY" },
  { systemKey: "NET_PAY_PAYABLE", accountCode: "2250", accountName: "Net Salaries Payable", accountType: "LIABILITY" },
  { systemKey: "RETAINED_EARNINGS", accountCode: "3000", accountName: "Retained Earnings", accountType: "EQUITY" },
  { systemKey: "FEE_INCOME", accountCode: "4000", accountName: "Tuition & Fee Income", accountType: "REVENUE" },
  { systemKey: "OTHER_INCOME", accountCode: "4100", accountName: "Other Income", accountType: "REVENUE" },
  { systemKey: "FEE_DISCOUNTS", accountCode: "4900", accountName: "Fee Discounts & Waivers", accountType: "REVENUE" },
  { systemKey: "GENERAL_EXPENSES", accountCode: "5000", accountName: "General Expenses", accountType: "EXPENSE" },
  { systemKey: "SALARIES_EXPENSE", accountCode: "5100", accountName: "Salaries & Wages", accountType: "EXPENSE" },
  { systemKey: "EMPLOYER_STATUTORY_EXPENSE", accountCode: "5110", accountName: "Employer Statutory Contributions", accountType: "EXPENSE" },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Makes sure every system account exists for the school. An existing account with the
 * same code is adopted (given the systemKey) instead of duplicated.
 */
export async function ensureLedgerSetup(db: Db, actor: Actor) {
  const existing = await db.chartOfAccount.findMany({ where: { tenantId: actor.tenantId }, select: { id: true, accountCode: true, systemKey: true } });
  const byKey = new Map(existing.filter((a) => a.systemKey).map((a) => [a.systemKey as string, a.id]));
  for (const acc of DEFAULT_ACCOUNTS) {
    if (byKey.has(acc.systemKey)) continue;
    const sameCode = existing.find((a) => a.accountCode === acc.accountCode && !a.systemKey);
    if (sameCode) {
      await db.chartOfAccount.update({ where: { id: sameCode.id }, data: { systemKey: acc.systemKey } });
      byKey.set(acc.systemKey, sameCode.id);
    } else {
      const created = await db.chartOfAccount.create({ data: { tenantId: actor.tenantId, ...acc, ...stampCreate(actor) } });
      byKey.set(acc.systemKey, created.id);
    }
  }
  return byKey as Map<SystemKey, string>;
}

/** The open financial year covering `date`; creates a calendar-year one if the school has none for that date. */
export async function financialYearFor(db: Db, actor: Actor, date: Date) {
  const fy = await db.financialYear.findFirst({
    where: { tenantId: actor.tenantId, startDate: { lte: date }, endDate: { gte: date } },
    orderBy: { startDate: "desc" },
  });
  if (fy) {
    if (fy.isClosed) throw new LedgerError(`Financial year ${fy.name} is closed, so nothing can be posted on ${date.toISOString().slice(0, 10)}.`);
    return fy;
  }
  const y = date.getFullYear();
  return db.financialYear.create({
    data: { tenantId: actor.tenantId, name: `FY ${y}`, startDate: new Date(y, 0, 1), endDate: new Date(y, 11, 31, 23, 59, 59), ...stampCreate(actor) },
  });
}

export class LedgerError extends Error {}

export type PostLine = { systemKey?: SystemKey; accountId?: string; debit?: number; credit?: number; description?: string };

/** Next entry number for the school, e.g. JE-2026-000042. */
async function nextEntryNumber(db: Db, tenantId: string, year: number) {
  const prefix = `JE-${year}-`;
  const last = await db.journalEntry.findFirst({ where: { tenantId, entryNumber: { startsWith: prefix } }, orderBy: { entryNumber: "desc" }, select: { entryNumber: true } });
  const n = last ? parseInt(last.entryNumber.slice(prefix.length), 10) || 0 : 0;
  return `${prefix}${String(n + 1).padStart(6, "0")}`;
}

/** Posts a balanced journal entry. Throws LedgerError if it does not balance. */
export async function postJournal(
  db: Db,
  actor: Actor,
  entry: { date: Date; description: string; sourceType: string; sourceId: string | null; lines: PostLine[]; reversalOfId?: string },
) {
  const lines = entry.lines
    .map((l) => ({ ...l, debit: round2(l.debit || 0), credit: round2(l.credit || 0) }))
    .filter((l) => l.debit > 0 || l.credit > 0);
  const dr = round2(lines.reduce((s, l) => s + l.debit, 0));
  const cr = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (!lines.length) throw new LedgerError("Nothing to post: every line is zero.");
  if (dr !== cr) throw new LedgerError(`Journal does not balance (debits ${dr}, credits ${cr}).`);

  const accounts = await ensureLedgerSetup(db, actor);
  const fy = await financialYearFor(db, actor, entry.date);
  const resolved = lines.map((l) => {
    const accountId = l.accountId || (l.systemKey ? accounts.get(l.systemKey) : undefined);
    if (!accountId) throw new LedgerError(`No ledger account for ${l.systemKey ?? "line"}.`);
    return { chartOfAccountId: accountId, debit: l.debit, credit: l.credit, description: l.description ?? null };
  });
  const year = entry.date.getFullYear();
  // Entry numbers are per school per year. Two postings at the same moment could read the same
  // "last number", so a transaction-scoped advisory lock serialises numbering for this school/year.
  const create = async (tx: Prisma.TransactionClient) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`je:${actor.tenantId}:${year}`}))`;
    return tx.journalEntry.create({
    data: {
      tenantId: actor.tenantId,
      financialYearId: fy.id,
      entryNumber: await nextEntryNumber(tx, actor.tenantId, year),
      entryDate: entry.date,
      description: entry.description.slice(0, 500),
      status: "POSTED",
      sourceType: entry.sourceType,
      sourceId: entry.sourceId,
      reversalOfId: entry.reversalOfId ?? null,
      ...stampCreate(actor),
      lines: { create: resolved },
    },
    include: { lines: true },
    });
  };
  // Inside a caller's transaction the lock lasts until it commits; otherwise open a short one.
  return "$transaction" in db ? (db as typeof prisma).$transaction(create) : create(db);
}

/** Ledger account for money received or paid by this method. Bank accounts with their own GL account win. */
export function cashAccountFor(method: PaymentMethod): SystemKey {
  if (method === "CASH") return "CASH";
  if (method === "MOBILE_MONEY") return "MOBILE_MONEY";
  return "BANK";
}

/** True if this document already has a (non-reversed) posting. Use it to keep postings idempotent. */
export async function isPosted(db: Db, tenantId: string, sourceType: string, sourceId: string) {
  const entries = await db.journalEntry.findMany({ where: { tenantId, sourceType, sourceId, status: "POSTED" }, select: { id: true, reversalOfId: true } });
  const reversed = new Set(entries.filter((e) => e.reversalOfId).map((e) => e.reversalOfId));
  return entries.some((e) => !e.reversalOfId && !reversed.has(e.id));
}

export async function postInvoice(
  db: Db,
  actor: Actor,
  inv: { id: string; invoiceNumber: string; issueDate: Date; subTotal: number; discount: number; totalAmount: number; studentName?: string },
) {
  if (await isPosted(db, actor.tenantId, "INVOICE", inv.id)) return null;
  return postJournal(db, actor, {
    date: inv.issueDate,
    description: `Invoice ${inv.invoiceNumber}${inv.studentName ? ` - ${inv.studentName}` : ""}`,
    sourceType: "INVOICE",
    sourceId: inv.id,
    lines: [
      { systemKey: "FEES_RECEIVABLE", debit: inv.totalAmount },
      { systemKey: "FEE_DISCOUNTS", debit: inv.discount },
      { systemKey: "FEE_INCOME", credit: inv.subTotal },
    ],
  });
}

export async function postPayment(
  db: Db,
  actor: Actor,
  pay: { id: string; receiptNumber: string; paymentDate: Date; amount: number; paymentMethod: PaymentMethod; studentName?: string; bankLedgerAccountId?: string | null; unallocated?: boolean },
) {
  if (await isPosted(db, actor.tenantId, "PAYMENT", pay.id)) return null;
  return postJournal(db, actor, {
    date: pay.paymentDate,
    description: `Receipt ${pay.receiptNumber}${pay.studentName ? ` - ${pay.studentName}` : ""}`,
    sourceType: "PAYMENT",
    sourceId: pay.id,
    lines: [
      pay.bankLedgerAccountId ? { accountId: pay.bankLedgerAccountId, debit: pay.amount } : { systemKey: cashAccountFor(pay.paymentMethod), debit: pay.amount },
      // Money with no invoice is a credit the school owes the student until it is allocated.
      { systemKey: pay.unallocated ? "FEES_IN_ADVANCE" : "FEES_RECEIVABLE", credit: pay.amount },
    ],
  });
}

export async function postRefund(
  db: Db,
  actor: Actor,
  ref: { id: string; refundDate: Date; amount: number; paymentMethod: PaymentMethod; receiptNumber: string; reason?: string | null; fromAdvance?: boolean },
) {
  if (await isPosted(db, actor.tenantId, "REFUND", ref.id)) return null;
  return postJournal(db, actor, {
    date: ref.refundDate,
    description: `Refund on receipt ${ref.receiptNumber}${ref.reason ? ` - ${ref.reason}` : ""}`,
    sourceType: "REFUND",
    sourceId: ref.id,
    lines: [
      { systemKey: ref.fromAdvance ? "FEES_IN_ADVANCE" : "FEES_RECEIVABLE", debit: ref.amount },
      { systemKey: cashAccountFor(ref.paymentMethod), credit: ref.amount },
    ],
  });
}

/** Reverses every live posting of a document (e.g. cancelled invoice, reversed payment). */
export async function reverseSource(db: Db, actor: Actor, sourceType: string, sourceId: string, reason: string, date = new Date()) {
  const entries = await db.journalEntry.findMany({ where: { tenantId: actor.tenantId, sourceType, sourceId, status: "POSTED" }, include: { lines: true } });
  const reversedIds = new Set(entries.filter((e) => e.reversalOfId).map((e) => e.reversalOfId));
  const out = [];
  for (const e of entries) {
    if (e.reversalOfId || reversedIds.has(e.id)) continue;
    out.push(
      await postJournal(db, actor, {
        date,
        description: `Reversal of ${e.entryNumber}: ${reason}`,
        sourceType,
        sourceId,
        reversalOfId: e.id,
        lines: e.lines.map((l) => ({ accountId: l.chartOfAccountId, debit: l.credit, credit: l.debit, description: l.description ?? undefined })),
      }),
    );
  }
  return out;
}

/** Payroll totals for one run. Deductions are what is withheld from staff; employer amounts are the school's own cost. */
export type PayrollTotals = {
  gross: number;
  paye: number;
  nssf: number;
  sha: number;
  housingLevy: number;
  otherDeductions: number;
  net: number;
  employerNssf?: number;
  employerHousingLevy?: number;
};

/**
 * Approving a payroll run (sourceType PAYROLL_RUN, sourceId = run id):
 *   Dr Salaries & Wages (gross)              Cr PAYE / NSSF / SHA / Housing Levy / Other deductions payable
 *   Dr Employer Statutory Contributions      Cr NSSF / Housing Levy payable (employer share)
 *                                            Cr Net Salaries Payable (net)
 * Throws LedgerError if gross - deductions does not equal net. Idempotent.
 */
export async function postPayrollRun(db: Db, actor: Actor, run: { id: string; period: string; date: Date; totals: PayrollTotals }) {
  if (await isPosted(db, actor.tenantId, "PAYROLL_RUN", run.id)) return null;
  const t = run.totals;
  const withheld = round2(t.paye + t.nssf + t.sha + t.housingLevy + t.otherDeductions);
  if (round2(t.gross - withheld) !== round2(t.net)) {
    throw new LedgerError(`Payroll ${run.period} does not add up: gross ${t.gross} minus deductions ${withheld} is not net ${t.net}.`);
  }
  const eNssf = round2(t.employerNssf ?? 0);
  const eHl = round2(t.employerHousingLevy ?? 0);
  return postJournal(db, actor, {
    date: run.date,
    description: `Payroll ${run.period}`,
    sourceType: "PAYROLL_RUN",
    sourceId: run.id,
    lines: [
      { systemKey: "SALARIES_EXPENSE", debit: t.gross },
      { systemKey: "EMPLOYER_STATUTORY_EXPENSE", debit: round2(eNssf + eHl) },
      { systemKey: "PAYE_PAYABLE", credit: t.paye },
      { systemKey: "NSSF_PAYABLE", credit: round2(t.nssf + eNssf) },
      { systemKey: "SHA_PAYABLE", credit: t.sha },
      { systemKey: "HOUSING_LEVY_PAYABLE", credit: round2(t.housingLevy + eHl) },
      { systemKey: "OTHER_DEDUCTIONS_PAYABLE", credit: t.otherDeductions },
      { systemKey: "NET_PAY_PAYABLE", credit: t.net },
    ],
  });
}

/**
 * Paying staff for an approved run (sourceType PAYROLL_PAYMENT, sourceId = run id):
 *   Dr Net Salaries Payable   Cr Bank (or the bank account's own ledger account)
 * Idempotent. Remitting PAYE/NSSF/SHA/Housing Levy is a separate manual or AP payment.
 */
export async function postPayrollPayment(db: Db, actor: Actor, run: { id: string; period: string; date: Date; net: number; bankLedgerAccountId?: string | null; method?: PaymentMethod }) {
  if (await isPosted(db, actor.tenantId, "PAYROLL_PAYMENT", run.id)) return null;
  return postJournal(db, actor, {
    date: run.date,
    description: `Salaries paid for ${run.period}`,
    sourceType: "PAYROLL_PAYMENT",
    sourceId: run.id,
    lines: [
      { systemKey: "NET_PAY_PAYABLE", debit: run.net },
      run.bankLedgerAccountId ? { accountId: run.bankLedgerAccountId, credit: run.net } : { systemKey: run.method ? cashAccountFor(run.method) : "BANK", credit: run.net },
    ],
  });
}

export const RECLASS_SOURCE = "OVERPAYMENT_RECLASS";

/**
 * Moves money received beyond what is owed out of Fees Receivable into Fees Received in Advance.
 * Re-runnable: for each invoice (and each legacy payment with no invoice that was credited to
 * Fees Receivable) it works out the target amount, compares it with what is already reclassified
 * (sourceType OVERPAYMENT_RECLASS, sourceId = invoice or payment id) and posts only the difference.
 *   invoice target = max(0, payments - refunds - invoice total)
 *   payment target = what its PAYMENT postings credited to Fees Receivable (0 once it is allocated)
 */
export async function reclassifyOverpayments(db: Db, actor: Actor, date = new Date()) {
  const accounts = await ensureLedgerSetup(db, actor);
  const recv = accounts.get("FEES_RECEIVABLE")!;
  const adv = accounts.get("FEES_IN_ADVANCE")!;
  const tenantId = actor.tenantId;

  const [invoices, paid, refunded, done, unlinked] = await Promise.all([
    db.invoice.findMany({ where: { tenantId, status: { notIn: ["CANCELLED", "DRAFT"] } }, select: { id: true, invoiceNumber: true, totalAmount: true } }),
    db.payment.groupBy({ by: ["invoiceId"], where: { tenantId, status: { notIn: ["REVERSED", "FAILED"] }, invoiceId: { not: null } }, _sum: { amount: true } }),
    db.refund.findMany({ where: { tenantId, payment: { invoiceId: { not: null } } }, select: { amount: true, payment: { select: { invoiceId: true } } } }),
    db.journalEntry.findMany({
      where: { tenantId, status: "POSTED", sourceType: RECLASS_SOURCE },
      select: { sourceId: true, lines: { where: { chartOfAccountId: adv }, select: { debit: true, credit: true } } },
    }),
    db.payment.findMany({ where: { tenantId, invoiceId: null, status: { notIn: ["REVERSED", "FAILED"] } }, select: { id: true, receiptNumber: true } }),
  ]);
  const already = new Map<string, number>();
  for (const e of done) already.set(e.sourceId!, round2((already.get(e.sourceId!) ?? 0) + e.lines.reduce((s, l) => s + l.credit - l.debit, 0)));

  const targets = new Map<string, { label: string; amount: number }>();
  const paidBy = new Map(paid.map((p) => [p.invoiceId!, p._sum.amount ?? 0]));
  const refundBy = new Map<string, number>();
  for (const r of refunded) refundBy.set(r.payment.invoiceId!, (refundBy.get(r.payment.invoiceId!) ?? 0) + r.amount);
  for (const inv of invoices) {
    const excess = round2((paidBy.get(inv.id) ?? 0) - (refundBy.get(inv.id) ?? 0) - inv.totalAmount);
    if (excess > 0 || already.has(inv.id)) targets.set(inv.id, { label: `invoice ${inv.invoiceNumber}`, amount: Math.max(0, excess) });
  }

  // Legacy credits posted before the Fees-in-Advance rule went to Fees Receivable; new ones already sit in Fees in Advance.
  if (unlinked.length) {
    const postings = await db.journalEntry.findMany({
      where: { tenantId, status: "POSTED", sourceType: "PAYMENT", sourceId: { in: unlinked.map((p) => p.id) } },
      select: { sourceId: true, lines: { where: { chartOfAccountId: recv }, select: { debit: true, credit: true } } },
    });
    const credited = new Map<string, number>();
    for (const e of postings) credited.set(e.sourceId!, round2((credited.get(e.sourceId!) ?? 0) + e.lines.reduce((s, l) => s + l.credit - l.debit, 0)));
    for (const p of unlinked) {
      const amount = Math.max(0, credited.get(p.id) ?? 0);
      if (amount > 0 || already.has(p.id)) targets.set(p.id, { label: `receipt ${p.receiptNumber}`, amount });
    }
  }

  // Hundreds of documents can need a move, so the journals are built in memory and saved in one
  // short batch (same fields and numbering as postJournal) instead of one round trip set per journal.
  const fy = await financialYearFor(db, actor, date);
  const year = date.getFullYear();
  const prefix = `JE-${year}-`;
  const entries: Prisma.JournalEntryCreateManyInput[] = [];
  const lines: Prisma.JournalLineCreateManyInput[] = [];
  let net = 0;
  for (const [sourceId, t] of targets) {
    const delta = round2(t.amount - (already.get(sourceId) ?? 0));
    if (Math.abs(delta) < 0.01) continue;
    const up = delta > 0;
    const id = crypto.randomUUID();
    entries.push({
      id,
      tenantId,
      financialYearId: fy.id,
      entryNumber: "",
      entryDate: date,
      description: (up ? `Overpayment on ${t.label} moved to Fees in Advance` : `Overpayment on ${t.label} returned to Fees Receivable`).slice(0, 500),
      status: "POSTED",
      sourceType: RECLASS_SOURCE,
      sourceId,
      ...stampCreate(actor),
    });
    const amt = Math.abs(delta);
    lines.push({ id: crypto.randomUUID(), journalEntryId: id, chartOfAccountId: up ? recv : adv, debit: amt, credit: 0 });
    lines.push({ id: crypto.randomUUID(), journalEntryId: id, chartOfAccountId: up ? adv : recv, debit: 0, credit: amt });
    net = round2(net + delta);
  }
  if (!entries.length) return { posted: 0, net: 0 };
  const save = async (tx: Prisma.TransactionClient) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`je:${tenantId}:${year}`}))`;
    const last = await nextEntryNumber(tx, tenantId, year);
    let n = parseInt(last.slice(prefix.length), 10);
    for (const e of entries) e.entryNumber = `${prefix}${String(n++).padStart(6, "0")}`;
    await tx.journalEntry.createMany({ data: entries });
    await tx.journalLine.createMany({ data: lines });
  };
  await ("$transaction" in db ? (db as typeof prisma).$transaction(save, { maxWait: 30_000, timeout: 120_000 }) : save(db));
  return { posted: entries.length, net };
}

/* ------------------------------------------------------------------------------------------
 * Read helpers for reports (trial balance, statements, ledgers). Only POSTED entries count;
 * reversals are POSTED mirror entries, so a reversed document nets to zero automatically.
 * ---------------------------------------------------------------------------------------- */

/** True when the account's normal balance is a debit (assets and expenses). */
export function isDebitNormal(type: AccountType) {
  return type === "ASSET" || type === "EXPENSE";
}

export type AccountBalance = {
  id: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  systemKey: string | null;
  isActive: boolean;
  debit: number;
  credit: number;
  /** Balance on the account's normal side (debit-normal: Dr - Cr, otherwise Cr - Dr). */
  balance: number;
};

/** Debit/credit totals per account from POSTED journal lines with entryDate in [from, to]. Every account is returned, even with no activity. */
export async function accountBalances(db: Db, tenantId: string, range: { from?: Date; to?: Date } = {}): Promise<AccountBalance[]> {
  const entryDate = range.from || range.to ? { ...(range.from ? { gte: range.from } : {}), ...(range.to ? { lte: range.to } : {}) } : undefined;
  const [accounts, sums] = await Promise.all([
    db.chartOfAccount.findMany({ where: { tenantId }, orderBy: { accountCode: "asc" } }),
    db.journalLine.groupBy({
      by: ["chartOfAccountId"],
      where: { journalEntry: { tenantId, status: "POSTED", ...(entryDate ? { entryDate } : {}) } },
      _sum: { debit: true, credit: true },
    }),
  ]);
  const byId = new Map(sums.map((s) => [s.chartOfAccountId, s._sum]));
  return accounts.map((a) => {
    const s = byId.get(a.id);
    const debit = round2(s?.debit ?? 0);
    const credit = round2(s?.credit ?? 0);
    return {
      id: a.id,
      accountCode: a.accountCode,
      accountName: a.accountName,
      accountType: a.accountType,
      systemKey: a.systemKey,
      isActive: a.isActive,
      debit,
      credit,
      balance: round2(isDebitNormal(a.accountType) ? debit - credit : credit - debit),
    };
  });
}

/** Trial balance: each account's net balance shown as a debit or credit, with column totals. */
export async function trialBalance(db: Db, tenantId: string, range: { from?: Date; to?: Date } = {}) {
  const balances = await accountBalances(db, tenantId, range);
  const rows = balances
    .filter((b) => b.debit !== 0 || b.credit !== 0)
    .map((b) => {
      const net = round2(b.debit - b.credit);
      return { ...b, netDebit: net > 0 ? net : 0, netCredit: net < 0 ? -net : 0 };
    });
  const totalDebit = round2(rows.reduce((s, r) => s + r.netDebit, 0));
  const totalCredit = round2(rows.reduce((s, r) => s + r.netCredit, 0));
  return { rows, totalDebit, totalCredit, balanced: totalDebit === totalCredit };
}

/** System keys that hold money (used by the cash flow statement). */
export const CASH_SYSTEM_KEYS: SystemKey[] = ["CASH", "PETTY_CASH", "BANK", "MOBILE_MONEY"];

/** Ids of the school's cash and bank ledger accounts: the cash system accounts plus any account a bank account posts to. */
export async function cashAccountIds(db: Db, tenantId: string) {
  const [sys, banks] = await Promise.all([
    db.chartOfAccount.findMany({ where: { tenantId, systemKey: { in: CASH_SYSTEM_KEYS } }, select: { id: true } }),
    db.bankAccount.findMany({ where: { tenantId, chartOfAccountId: { not: null } }, select: { chartOfAccountId: true } }),
  ]);
  return Array.from(new Set([...sys.map((a) => a.id), ...banks.map((b) => b.chartOfAccountId as string)]));
}

/**
 * Human labels for journal sources, keyed "TYPE:id": invoice number, receipt number, refund's receipt.
 * Unknown types get no label (show the entry number instead).
 */
export async function sourceLabels(db: Db, tenantId: string, entries: { sourceType: string | null; sourceId: string | null }[]) {
  const ids = (t: string) => Array.from(new Set(entries.filter((e) => e.sourceType === t && e.sourceId).map((e) => e.sourceId as string)));
  const [inv, pay, ref] = await Promise.all([
    ids("INVOICE").length ? db.invoice.findMany({ where: { tenantId, id: { in: ids("INVOICE") } }, select: { id: true, invoiceNumber: true } }) : [],
    ids("PAYMENT").length ? db.payment.findMany({ where: { tenantId, id: { in: ids("PAYMENT") } }, select: { id: true, receiptNumber: true } }) : [],
    ids("REFUND").length ? db.refund.findMany({ where: { tenantId, id: { in: ids("REFUND") } }, select: { id: true, payment: { select: { receiptNumber: true } } } }) : [],
  ]);
  const out = new Map<string, string>();
  inv.forEach((i) => out.set(`INVOICE:${i.id}`, i.invoiceNumber));
  pay.forEach((p) => out.set(`PAYMENT:${p.id}`, p.receiptNumber));
  ref.forEach((r) => out.set(`REFUND:${r.id}`, `Refund on ${r.payment.receiptNumber}`));
  return out;
}
