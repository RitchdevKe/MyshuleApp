"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { ensureLedgerSetup, postJournal, reverseSource, LedgerError, type PostLine } from "@/lib/ledger";

type Result = { success: true; message: string } | { success: false; error: string; fieldErrors?: Record<string, string> };
const TX = { maxWait: 15000, timeout: 30000 };
const PATH = "/dashboard/finance/banking-cash";

function fail(e: unknown, fallback: string): Result {
  if (e instanceof LedgerError) return { success: false, error: e.message };
  console.error(fallback, e);
  return { success: false, error: fallback };
}

export type BankAccountInput = {
  bankName: string;
  accountName: string;
  accountNumber: string;
  branchName?: string;
  swiftCode?: string;
  currency?: string;
  /** "SUB" = new ledger sub-account (1011, 1012...), "SYSTEM" = the main Bank account 1010 */
  ledgerMode?: "SUB" | "SYSTEM";
  openingBalance?: number;
  openingDate?: string;
};

function validate(d: BankAccountInput) {
  const fe: Record<string, string> = {};
  if (!d.bankName?.trim()) fe.bankName = "Bank name is required.";
  if (!d.accountName?.trim()) fe.accountName = "Account name is required.";
  const num = (d.accountNumber ?? "").replace(/\s+/g, "");
  if (!num) fe.accountNumber = "Account number is required.";
  else if (!/^[A-Za-z0-9-]{4,30}$/.test(num)) fe.accountNumber = "Use 4-30 letters, digits or dashes.";
  const cur = (d.currency || "KES").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(cur)) fe.currency = "Use a 3-letter currency code, e.g. KES.";
  if (d.openingBalance !== undefined && (isNaN(d.openingBalance) || d.openingBalance < 0)) fe.openingBalance = "Opening balance cannot be negative.";
  return { fe, num, cur };
}

async function duplicateNumber(tenantId: string, num: string, exceptId?: string) {
  const rows = await prisma.bankAccount.findMany({ where: { tenantId, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { accountNumber: true } });
  return rows.some((r) => r.accountNumber.replace(/\s+/g, "").toLowerCase() === num.toLowerCase());
}

export async function addBankAccount(d: BankAccountInput): Promise<Result> {
  const actor = await getActor();
  const { fe, num, cur } = validate(d);
  if (!fe.accountNumber && (await duplicateNumber(actor.tenantId, num))) fe.accountNumber = "This school already has a bank account with that number.";
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };
  try {
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    const created = await prisma.$transaction(async (tx) => {
      const keys = await ensureLedgerSetup(tx, actor);
      let coaId: string;
      if (d.ledgerMode === "SYSTEM") {
        coaId = keys.get("BANK")!;
        const taken = await tx.bankAccount.findFirst({ where: { tenantId: actor.tenantId, chartOfAccountId: coaId }, select: { bankName: true, accountNumber: true } });
        if (taken) throw new LedgerError(`The main Bank account (1010) is already linked to ${taken.bankName} ${taken.accountNumber}. Choose "New ledger sub-account".`);
      } else {
        const codes = new Set((await tx.chartOfAccount.findMany({ where: { tenantId: actor.tenantId }, select: { accountCode: true } })).map((c) => c.accountCode));
        let n = 1011;
        while (codes.has(String(n)) && n < 1100) n++;
        if (n >= 1100) throw new LedgerError("No free asset codes left between 1011 and 1099 for a new bank ledger account.");
        const coa = await tx.chartOfAccount.create({
          data: {
            tenantId: actor.tenantId,
            ...stampCreate(actor),
            accountCode: String(n),
            accountName: `Bank - ${d.bankName.trim()} ${num.slice(-4)}`.slice(0, 120),
            accountType: "ASSET",
            description: `Ledger account for bank account ${num}`,
          },
        });
        coaId = coa.id;
      }
      const acc = await tx.bankAccount.create({
        data: {
          tenantId: actor.tenantId,
          ...stampCreate(actor),
          bankName: d.bankName.trim(),
          accountName: d.accountName.trim(),
          accountNumber: num,
          branchName: d.branchName?.trim() || null,
          swiftCode: d.swiftCode?.trim() || null,
          currency: cur,
          isActive: true,
          chartOfAccountId: coaId,
        },
      });
      if (d.openingBalance && d.openingBalance > 0) {
        const date = d.openingDate ? new Date(d.openingDate) : new Date();
        const t = await tx.bankTransaction.create({
          data: { bankAccountId: acc.id, ...stampCreate(actor), type: "IN", amount: d.openingBalance, description: "Opening balance", date, reference: "OPENING" },
        });
        await postJournal(tx, actor, {
          date,
          description: `Opening balance - ${acc.bankName} ${acc.accountNumber}`,
          sourceType: "BANK_TXN",
          sourceId: t.id,
          lines: [{ accountId: coaId, debit: d.openingBalance }, { systemKey: "RETAINED_EARNINGS", credit: d.openingBalance }],
        });
      }
      return acc;
    }, TX);
    await audit(actor, "CREATE", "BankAccount", created.id, { bankName: created.bankName, accountNumber: created.accountNumber, ledgerMode: d.ledgerMode ?? "SUB", openingBalance: d.openingBalance ?? 0 });
    revalidatePath(PATH, "layout");
    return { success: true, message: `Bank account ${created.bankName} ${created.accountNumber} added.` };
  } catch (e) {
    return fail(e, "Failed to add bank account");
  }
}

export async function updateBankAccount(id: string, d: BankAccountInput & { isActive?: boolean }): Promise<Result> {
  const actor = await getActor();
  const existing = await prisma.bankAccount.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!existing) return { success: false, error: "Bank account not found." };
  const { fe, num, cur } = validate({ ...d, openingBalance: undefined });
  if (!fe.accountNumber && (await duplicateNumber(actor.tenantId, num, id))) fe.accountNumber = "This school already has a bank account with that number.";
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };
  try {
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    await prisma.$transaction(async (tx) => {
      await tx.bankAccount.updateMany({
        where: { id, tenantId: actor.tenantId },
        data: {
          bankName: d.bankName.trim(),
          accountName: d.accountName.trim(),
          accountNumber: num,
          branchName: d.branchName?.trim() || null,
          swiftCode: d.swiftCode?.trim() || null,
          currency: cur,
          ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
          ...stampUpdate(actor),
        },
      });
      // Keep a dedicated sub-account's name in step with the bank (never rename the system Bank account).
      if (existing.chartOfAccountId) {
        await tx.chartOfAccount.updateMany({
          where: { id: existing.chartOfAccountId, tenantId: actor.tenantId, systemKey: null },
          data: { accountName: `Bank - ${d.bankName.trim()} ${num.slice(-4)}`.slice(0, 120), ...stampUpdate(actor) },
        });
      }
    }, TX);
    await audit(actor, "UPDATE", "BankAccount", id, { bankName: d.bankName, accountNumber: num, isActive: d.isActive });
    revalidatePath(PATH, "layout");
    return { success: true, message: "Bank account updated." };
  } catch (e) {
    return fail(e, "Failed to update bank account");
  }
}

/** Deletes an unused account; an account with history is deactivated instead so the ledger stays intact. */
export async function deleteBankAccount(id: string): Promise<Result> {
  const actor = await getActor();
  const acc = await prisma.bankAccount.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!acc) return { success: false, error: "Bank account not found." };
  const [txCount, lineCount] = await Promise.all([
    prisma.bankTransaction.count({ where: { bankAccountId: id } }),
    acc.chartOfAccountId ? prisma.journalLine.count({ where: { chartOfAccountId: acc.chartOfAccountId } }) : Promise.resolve(0),
  ]);
  try {
    if (txCount > 0 || lineCount > 0) {
      await prisma.bankAccount.updateMany({ where: { id, tenantId: actor.tenantId }, data: { isActive: false, ...stampUpdate(actor) } });
      await audit(actor, "ARCHIVE", "BankAccount", id, { reason: "has transactions", txCount, lineCount });
      revalidatePath(PATH, "layout");
      return { success: true, message: "This account has transactions, so it was deactivated instead of deleted." };
    }
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    await prisma.$transaction(async (tx) => {
      await tx.bankAccount.deleteMany({ where: { id, tenantId: actor.tenantId } });
      if (acc.chartOfAccountId) await tx.chartOfAccount.deleteMany({ where: { id: acc.chartOfAccountId, tenantId: actor.tenantId, systemKey: null } });
    }, TX);
    await audit(actor, "DELETE", "BankAccount", id, { bankName: acc.bankName, accountNumber: acc.accountNumber });
    revalidatePath(PATH, "layout");
    return { success: true, message: "Bank account deleted." };
  } catch (e) {
    return fail(e, "Failed to delete bank account");
  }
}

export type BankTxnKind = "DEPOSIT" | "WITHDRAWAL" | "CHARGE" | "INTEREST";

/**
 * Records a deposit / withdrawal / bank charge / interest and posts it (sourceType BANK_TXN):
 *   DEPOSIT     Dr bank      Cr contra (default Cash on Hand)
 *   WITHDRAWAL  Dr contra    Cr bank   (default Cash on Hand)
 *   CHARGE      Dr contra    Cr bank   (default General Expenses)
 *   INTEREST    Dr bank      Cr contra (default Other Income)
 */
export async function recordBankTransaction(d: {
  bankAccountId: string;
  kind: BankTxnKind;
  amount: number;
  date: string;
  description: string;
  reference?: string;
  contraAccountId?: string;
}): Promise<Result> {
  const actor = await getActor();
  const fe: Record<string, string> = {};
  if (!d.bankAccountId) fe.bankAccountId = "Choose a bank account.";
  if (!["DEPOSIT", "WITHDRAWAL", "CHARGE", "INTEREST"].includes(d.kind)) fe.kind = "Choose a transaction type.";
  if (!(d.amount > 0)) fe.amount = "Amount must be greater than 0.";
  if (!d.date || isNaN(new Date(d.date).getTime())) fe.date = "Enter a valid date.";
  if (!d.description?.trim()) fe.description = "Description is required.";
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };

  const bank = await prisma.bankAccount.findFirst({ where: { id: d.bankAccountId, tenantId: actor.tenantId } });
  if (!bank) return { success: false, error: "Bank account not found." };
  if (!bank.isActive) return { success: false, error: "This bank account is inactive." };
  if (!bank.chartOfAccountId) return { success: false, error: "This bank account has no ledger account. Edit it and save to link one." };
  if (d.contraAccountId) {
    if (d.contraAccountId === bank.chartOfAccountId) return { success: false, error: "The other account cannot be the bank's own ledger account.", fieldErrors: { contraAccountId: "Pick a different account." } };
    const ok = await prisma.chartOfAccount.count({ where: { id: d.contraAccountId, tenantId: actor.tenantId, isActive: true } });
    if (!ok) return { success: false, error: "Ledger account not found.", fieldErrors: { contraAccountId: "Pick a valid account." } };
  }
  const isIn = d.kind === "DEPOSIT" || d.kind === "INTEREST";
  const defaultKey = d.kind === "CHARGE" ? "GENERAL_EXPENSES" : d.kind === "INTEREST" ? "OTHER_INCOME" : "CASH";
  const contra: PostLine = d.contraAccountId ? { accountId: d.contraAccountId } : { systemKey: defaultKey };
  const date = new Date(d.date);
  const label = { DEPOSIT: "Deposit", WITHDRAWAL: "Withdrawal", CHARGE: "Bank charge", INTEREST: "Interest" }[d.kind];
  try {
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    const t = await prisma.$transaction(async (tx) => {
      const row = await tx.bankTransaction.create({
        data: { bankAccountId: bank.id, ...stampCreate(actor), type: isIn ? "IN" : "OUT", amount: d.amount, date, description: `${label}: ${d.description.trim()}`.slice(0, 300), reference: d.reference?.trim() || null },
      });
      await postJournal(tx, actor, {
        date,
        description: `${label} - ${bank.bankName} ${bank.accountNumber}: ${d.description.trim()}`,
        sourceType: "BANK_TXN",
        sourceId: row.id,
        lines: isIn
          ? [{ accountId: bank.chartOfAccountId!, debit: d.amount }, { ...contra, credit: d.amount }]
          : [{ ...contra, debit: d.amount }, { accountId: bank.chartOfAccountId!, credit: d.amount }],
      });
      return row;
    }, TX);
    await audit(actor, "CREATE", "BankTransaction", t.id, { kind: d.kind, amount: d.amount, bankAccountId: bank.id });
    revalidatePath(PATH, "layout");
    return { success: true, message: `${label} of KSh ${d.amount.toLocaleString()} recorded and posted to the ledger.` };
  } catch (e) {
    return fail(e, "Failed to record transaction");
  }
}

/** Moves money between two of the school's bank accounts: Dr destination bank, Cr source bank. */
export async function recordTransfer(d: { fromAccountId: string; toAccountId: string; amount: number; description: string; date: string; reference?: string }): Promise<Result> {
  const actor = await getActor();
  const fe: Record<string, string> = {};
  if (!d.fromAccountId) fe.fromAccountId = "Choose the source account.";
  if (!d.toAccountId) fe.toAccountId = "Choose the destination account.";
  if (d.fromAccountId && d.fromAccountId === d.toAccountId) fe.toAccountId = "Cannot transfer to the same account.";
  if (!(d.amount > 0)) fe.amount = "Amount must be greater than 0.";
  if (!d.date || isNaN(new Date(d.date).getTime())) fe.date = "Enter a valid date.";
  if (!d.description?.trim()) fe.description = "Description is required.";
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };
  const accs = await prisma.bankAccount.findMany({ where: { tenantId: actor.tenantId, id: { in: [d.fromAccountId, d.toAccountId] } } });
  const from = accs.find((a) => a.id === d.fromAccountId);
  const to = accs.find((a) => a.id === d.toAccountId);
  if (!from || !to) return { success: false, error: "Bank account not found." };
  if (!from.isActive || !to.isActive) return { success: false, error: "Both accounts must be active." };
  if (!from.chartOfAccountId || !to.chartOfAccountId) return { success: false, error: "Both accounts need a ledger account." };
  if (from.chartOfAccountId === to.chartOfAccountId) return { success: false, error: "Both accounts post to the same ledger account, so a transfer would not change any balance." };
  const date = new Date(d.date);
  try {
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    const out = await prisma.$transaction(async (tx) => {
      const ref = d.reference?.trim() || null;
      const o = await tx.bankTransaction.create({ data: { bankAccountId: from.id, ...stampCreate(actor), type: "OUT", amount: d.amount, date, description: `Transfer to ${to.bankName} ${to.accountNumber}: ${d.description.trim()}`.slice(0, 300), reference: ref } });
      const transferRef = ref ?? `TRF-${o.id.slice(0, 8).toUpperCase()}`;
      if (!ref) await tx.bankTransaction.update({ where: { id: o.id }, data: { reference: transferRef } });
      const i = await tx.bankTransaction.create({ data: { bankAccountId: to.id, ...stampCreate(actor), type: "IN", amount: d.amount, date, description: `Transfer from ${from.bankName} ${from.accountNumber}: ${d.description.trim()}`.slice(0, 300), reference: transferRef } });
      await postJournal(tx, actor, {
        date,
        description: `Transfer ${from.bankName} ${from.accountNumber} -> ${to.bankName} ${to.accountNumber}: ${d.description.trim()}`,
        sourceType: "BANK_TXN",
        sourceId: o.id,
        lines: [{ accountId: to.chartOfAccountId!, debit: d.amount, description: `in:${i.id}` }, { accountId: from.chartOfAccountId!, credit: d.amount, description: `out:${o.id}` }],
      });
      return o;
    }, TX);
    await audit(actor, "CREATE", "BankTransaction", out.id, { kind: "TRANSFER", amount: d.amount, from: from.id, to: to.id });
    revalidatePath(PATH, "layout");
    return { success: true, message: `Transfer of KSh ${d.amount.toLocaleString()} recorded and posted.` };
  } catch (e) {
    return fail(e, "Failed to record transfer");
  }
}

/** Removes an unreconciled bank transaction; its journal is reversed (never deleted) so the ledger keeps the history. */
export async function deleteBankTransaction(id: string, reason: string): Promise<Result> {
  const actor = await getActor();
  const t = await prisma.bankTransaction.findFirst({ where: { id, bankAccount: { tenantId: actor.tenantId } } });
  if (!t) return { success: false, error: "Transaction not found." };
  if (t.isReconciled) return { success: false, error: "This transaction is reconciled and cannot be removed." };
  if (t.reference?.startsWith("PETTY:")) return { success: false, error: "This withdrawal funded a petty cash top-up. Void the top-up under Petty Cash instead." };
  if (!reason?.trim()) return { success: false, error: "Give a reason for removing it." };
  try {
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    const removed = await prisma.$transaction(async (tx) => {
      // A transfer has one journal (sourced on its OUT leg) and two bank rows sharing a reference.
      let ids = [t.id];
      const own = await tx.journalEntry.findFirst({ where: { tenantId: actor.tenantId, sourceType: "BANK_TXN", sourceId: t.id }, select: { id: true } });
      if (!own) {
        const line = await tx.journalLine.findFirst({ where: { description: `in:${t.id}`, journalEntry: { tenantId: actor.tenantId, sourceType: "BANK_TXN" } }, select: { journalEntry: { select: { sourceId: true } } } });
        if (line?.journalEntry.sourceId) ids = [line.journalEntry.sourceId, t.id];
      } else {
        const inLine = await tx.journalLine.findFirst({ where: { journalEntryId: own.id, description: { startsWith: "in:" } }, select: { description: true } });
        if (inLine?.description) ids.push(inLine.description.slice(3));
      }
      const rows = await tx.bankTransaction.findMany({ where: { id: { in: ids }, bankAccount: { tenantId: actor.tenantId } } });
      if (rows.some((r) => r.isReconciled)) throw new LedgerError("The other side of this transfer is reconciled, so it cannot be removed.");
      for (const r of rows) await reverseSource(tx, actor, "BANK_TXN", r.id, reason.trim());
      await tx.bankTransaction.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
      return rows.map((r) => r.id);
    }, TX);
    await audit(actor, "DELETE", "BankTransaction", id, { reason: reason.trim(), removed, amount: t.amount });
    revalidatePath(PATH, "layout");
    return { success: true, message: removed.length > 1 ? "Transfer removed and its journal reversed." : "Transaction removed and its journal reversed." };
  } catch (e) {
    return fail(e, "Failed to remove transaction");
  }
}
