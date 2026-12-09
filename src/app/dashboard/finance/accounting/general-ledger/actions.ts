"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getActor, audit } from "@/lib/ownership";
import { postInvoice, postPayment, postRefund, reclassifyOverpayments, LedgerError, isDebitNormal } from "@/lib/ledger";

const TX = { maxWait: 15000, timeout: 30000 };
/** Documents per call; the client calls again until nothing is left. */
const BATCH = 300;

/**
 * A stand-in for the Prisma client that lets postInvoice / postPayment / postRefund run their normal
 * rules (balance check, account lookup, financial year and closed-year check, entry numbering) while
 * collecting the journals in memory, so a whole batch is saved in one round trip instead of ~8 per
 * document. Reads it cannot answer from memory go to the database; account/year creation is real.
 * Only for documents already known to be unposted (isPosted's lookup returns nothing).
 */
/** Gives the batch's entries consecutive numbers after the school's current last number for each year prefix. */
async function renumber(tenantId: string, entries: { entryNumber: string }[]) {
  const prefixes = Array.from(new Set(entries.map((e) => e.entryNumber.slice(0, e.entryNumber.lastIndexOf("-") + 1))));
  for (const prefix of prefixes) {
    const last = await prisma.journalEntry.findFirst({ where: { tenantId, entryNumber: { startsWith: prefix } }, orderBy: { entryNumber: "desc" }, select: { entryNumber: true } });
    let n = last ? parseInt(last.entryNumber.slice(prefix.length), 10) || 0 : 0;
    for (const e of entries) if (e.entryNumber.startsWith(prefix)) e.entryNumber = `${prefix}${String(++n).padStart(6, "0")}`;
  }
}

async function makeRecorder(tenantId: string) {
  const accounts = await prisma.chartOfAccount.findMany({ where: { tenantId }, select: { id: true, accountCode: true, systemKey: true } });
  const years = await prisma.financialYear.findMany({ where: { tenantId } });
  const lastNumber = new Map<string, number>();
  const entries: any[] = [];
  const lines: any[] = [];
  const db: any = {
    // postJournal's numbering lock: not needed here, the batch is renumbered (with retry) when saved.
    $executeRaw: async () => 0,
    chartOfAccount: {
      findMany: async () => accounts,
      update: async (args: any) => { const r = await prisma.chartOfAccount.update(args); const a = accounts.find((x) => x.id === r.id); if (a) a.systemKey = r.systemKey; return r; },
      create: async (args: any) => { const r = await prisma.chartOfAccount.create(args); accounts.push({ id: r.id, accountCode: r.accountCode, systemKey: r.systemKey }); return r; },
    },
    financialYear: {
      findFirst: async ({ where }: any) => {
        const d: Date = where.startDate.lte;
        return years.filter((y) => y.startDate <= d && y.endDate >= d).sort((a, b) => b.startDate.getTime() - a.startDate.getTime())[0] ?? null;
      },
      create: async (args: any) => { const r = await prisma.financialYear.create(args); years.push(r); return r; },
    },
    journalEntry: {
      findMany: async () => [],
      findFirst: async ({ where }: any) => {
        const prefix: string = where.entryNumber.startsWith;
        if (!lastNumber.has(prefix)) {
          const last = await prisma.journalEntry.findFirst({ where: { tenantId, entryNumber: { startsWith: prefix } }, orderBy: { entryNumber: "desc" }, select: { entryNumber: true } });
          lastNumber.set(prefix, last ? parseInt(last.entryNumber.slice(prefix.length), 10) || 0 : 0);
        }
        const n = lastNumber.get(prefix)!;
        return n ? { entryNumber: `${prefix}${String(n).padStart(6, "0")}` } : null;
      },
      create: async ({ data }: any) => {
        const id = randomUUID();
        const { lines: nested, ...entry } = data;
        const prefix = entry.entryNumber.slice(0, entry.entryNumber.lastIndexOf("-") + 1);
        lastNumber.set(prefix, parseInt(entry.entryNumber.slice(prefix.length), 10));
        entries.push({ ...entry, id });
        const ls = nested.create.map((l: any) => ({ ...l, id: randomUUID(), journalEntryId: id }));
        lines.push(...ls);
        return { ...entry, id, lines: ls };
      },
    },
  };
  return { db, entries, lines };
}

async function postedIds(tenantId: string, sourceType: string) {
  const rows = await prisma.journalEntry.findMany({ where: { tenantId, sourceType, sourceId: { not: null } }, select: { sourceId: true }, distinct: ["sourceId"] });
  return rows.map((r) => r.sourceId as string);
}

/** Documents that should be in the ledger but have no journal entry at all (a reversed posting still counts as handled). */
async function findUnposted(tenantId: string, take?: number) {
  const [invDone, payDone, refDone] = await Promise.all([postedIds(tenantId, "INVOICE"), postedIds(tenantId, "PAYMENT"), postedIds(tenantId, "REFUND")]);
  const [invoices, payments, refunds] = await Promise.all([
    prisma.invoice.findMany({
      where: { tenantId, status: { notIn: ["CANCELLED", "DRAFT"] }, id: { notIn: invDone } },
      select: { id: true, invoiceNumber: true, issueDate: true, subTotal: true, discount: true, totalAmount: true, student: { select: { firstName: true, lastName: true } } },
      orderBy: { issueDate: "asc" },
      ...(take ? { take } : {}),
    }),
    prisma.payment.findMany({
      where: { tenantId, status: { notIn: ["REVERSED", "FAILED"] }, id: { notIn: payDone } },
      select: { id: true, receiptNumber: true, paymentDate: true, amount: true, paymentMethod: true, invoiceId: true, student: { select: { firstName: true, lastName: true } } },
      orderBy: { paymentDate: "asc" },
      ...(take ? { take } : {}),
    }),
    prisma.refund.findMany({
      where: { tenantId, id: { notIn: refDone } },
      select: { id: true, refundDate: true, amount: true, reason: true, payment: { select: { paymentMethod: true, receiptNumber: true, invoiceId: true } } },
      orderBy: { refundDate: "asc" },
      ...(take ? { take } : {}),
    }),
  ]);
  return { invoices, payments, refunds };
}

export async function getUnpostedCounts() {
  const actor = await getActor();
  const [invDone, payDone, refDone] = await Promise.all([postedIds(actor.tenantId, "INVOICE"), postedIds(actor.tenantId, "PAYMENT"), postedIds(actor.tenantId, "REFUND")]);
  const [invoices, payments, refunds] = await Promise.all([
    prisma.invoice.count({ where: { tenantId: actor.tenantId, status: { notIn: ["CANCELLED", "DRAFT"] }, id: { notIn: invDone } } }),
    prisma.payment.count({ where: { tenantId: actor.tenantId, status: { notIn: ["REVERSED", "FAILED"] }, id: { notIn: payDone } } }),
    prisma.refund.count({ where: { tenantId: actor.tenantId, id: { notIn: refDone } } }),
  ]);
  return { invoices, payments, refunds };
}

export type BackfillResult =
  | { success: true; posted: { invoices: number; payments: number; refunds: number }; failed: { doc: string; error: string }[]; remaining: { invoices: number; payments: number; refunds: number } }
  | { success: false; error: string };

/**
 * Idempotent: posts every invoice, payment and refund of the school that has no journal entry yet,
 * using the standard posting rules (postInvoice / postPayment / postRefund). A document that fails
 * (e.g. dated in a closed year) is reported and skipped; the rest of the batch is saved together.
 * Posts up to BATCH documents per call; call again while anything remains.
 */
export async function postUnpostedDocuments(skip: string[] = []): Promise<BackfillResult> {
  try {
    const session = await getSession();
    if (!session || !/admin|finance|account|bursar/i.test(session.roleName ?? "")) {
      return { success: false, error: "Only administrators and finance staff can post documents to the ledger." };
    }
    const actor = await getActor();
    const { invoices, payments, refunds } = await findUnposted(actor.tenantId, 400);
    const skipSet = new Set(skip);
    type Job = { date: Date; key: string; label: string; kind: "invoices" | "payments" | "refunds"; run: (tx: any) => Promise<unknown> };
    const jobs: Job[] = [
      ...invoices.map((i): Job => ({
        date: i.issueDate, key: `INVOICE:${i.id}`, label: `Invoice ${i.invoiceNumber}`, kind: "invoices",
        run: (tx) => postInvoice(tx, actor, { ...i, studentName: i.student ? `${i.student.firstName} ${i.student.lastName}` : undefined }),
      })),
      ...payments.map((p): Job => ({
        date: p.paymentDate, key: `PAYMENT:${p.id}`, label: `Receipt ${p.receiptNumber}`, kind: "payments",
        run: (tx) => postPayment(tx, actor, { ...p, unallocated: !p.invoiceId, studentName: p.student ? `${p.student.firstName} ${p.student.lastName}` : undefined }),
      })),
      ...refunds.map((r): Job => ({
        date: r.refundDate, key: `REFUND:${r.id}`, label: `Refund on ${r.payment.receiptNumber}`, kind: "refunds",
        run: (tx) => postRefund(tx, actor, { id: r.id, refundDate: r.refundDate, amount: r.amount, reason: r.reason, paymentMethod: r.payment.paymentMethod, receiptNumber: r.payment.receiptNumber, fromAdvance: !r.payment.invoiceId }),
      })),
    ]
      .filter((j) => !skipSet.has(j.key))
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    const posted = { invoices: 0, payments: 0, refunds: 0 };
    const failed: { doc: string; error: string }[] = [];
    const recorder = await makeRecorder(actor.tenantId);
    const batch = jobs.slice(0, BATCH);
    const done: Job[] = [];
    for (const job of batch) {
      try {
        const res = await job.run(recorder.db);
        if (res) done.push(job);
      } catch (e) {
        failed.push({ doc: job.key, error: e instanceof LedgerError ? `${job.label}: ${e.message}` : `${job.label}: could not post` });
        if (!(e instanceof LedgerError)) console.error("postUnpostedDocuments", job.key, e);
      }
    }
    if (recorder.entries.length) {
      // All journals of the batch are written together: either every one is saved or none is.
      // Other users may have posted while the batch was prepared, so entry numbers are re-assigned
      // from the latest number just before saving, and retried if someone takes one meanwhile.
      for (let attempt = 0; ; attempt++) {
        await renumber(actor.tenantId, recorder.entries);
        try {
          await prisma.$transaction([
            prisma.journalEntry.createMany({ data: recorder.entries }),
            prisma.journalLine.createMany({ data: recorder.lines }),
          ]);
          break;
        } catch (e: any) {
          if (e?.code !== "P2002" || attempt >= 4) throw e;
        }
      }
      done.forEach((j) => posted[j.kind]++);
    }
    const total = posted.invoices + posted.payments + posted.refunds;
    if (total || failed.length) await audit(actor, "POST_UNPOSTED", "JournalEntry", null, { ...posted, failed: failed.length });
    const remaining = await getUnpostedCounts();
    revalidatePath("/dashboard/finance/accounting/general-ledger");
    revalidatePath("/dashboard/finance/accounting/journals");
    return { success: true, posted, failed, remaining };
  } catch (e) {
    console.error("postUnpostedDocuments", e);
    return { success: false, error: "Posting stopped because of an unexpected error. Run it again to continue." };
  }
}

/**
 * Moves money received beyond what is owed (overpaid invoices, legacy unallocated receipts) from
 * Fees Receivable to Fees Received in Advance. Re-runnable: posts only the difference each time.
 */
export async function moveOverpaymentsToAdvance(): Promise<{ success: true; posted: number; net: number } | { success: false; error: string }> {
  try {
    const session = await getSession();
    if (!session || !/admin|finance|account|bursar/i.test(session.roleName ?? "")) {
      return { success: false, error: "Only administrators and finance staff can reclassify overpayments." };
    }
    const actor = await getActor();
    // Reads run outside a transaction; the journals are saved in one short locked batch.
    const rc = await reclassifyOverpayments(prisma, actor);
    if (rc.posted) await audit(actor, "RECLASSIFY_OVERPAYMENTS", "JournalEntry", null, rc);
    revalidatePath("/dashboard/finance/accounting/general-ledger");
    return { success: true, ...rc };
  } catch (e) {
    console.error("moveOverpaymentsToAdvance", e);
    return { success: false, error: e instanceof LedgerError ? e.message : "Could not reclassify overpayments. Try again." };
  }
}

/** CSV of one account's ledger (or all lines) for a date range, with running balance. */
export async function exportLedgerCsv(accountId: string, from?: string, to?: string): Promise<{ success: true; csv: string; filename: string } | { success: false; error: string }> {
  try {
    const actor = await getActor();
    const range = {
      ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
      ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
    };
    const account = accountId !== "all" ? await prisma.chartOfAccount.findFirst({ where: { id: accountId, tenantId: actor.tenantId } }) : null;
    if (accountId !== "all" && !account) return { success: false, error: "Account not found." };
    const lines = await prisma.journalLine.findMany({
      where: {
        ...(account ? { chartOfAccountId: account.id } : {}),
        journalEntry: { tenantId: actor.tenantId, status: "POSTED", ...(from || to ? { entryDate: range } : {}) },
      },
      include: { journalEntry: true, account: true },
      orderBy: [{ journalEntry: { entryDate: "asc" } }, { journalEntry: { entryNumber: "asc" } }],
      take: 50000,
    });
    let running = 0;
    if (account && from) {
      const prior = await prisma.journalLine.aggregate({
        where: { chartOfAccountId: account.id, journalEntry: { tenantId: actor.tenantId, status: "POSTED", entryDate: { lt: new Date(`${from}T00:00:00`) } } },
        _sum: { debit: true, credit: true },
      });
      const d = prior._sum.debit ?? 0, c = prior._sum.credit ?? 0;
      running = isDebitNormal(account.accountType) ? d - c : c - d;
    }
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Date", "Entry", "Account", "Description", "Source", "Debit", "Credit", ...(account ? ["Balance"] : [])].map(esc).join(",")];
    if (account && from) rows.push([from, "", `${account.accountCode} ${account.accountName}`, "Opening balance", "", "", "", running.toFixed(2)].map(esc).join(","));
    for (const l of lines) {
      if (account) running += isDebitNormal(account.accountType) ? l.debit - l.credit : l.credit - l.debit;
      rows.push(
        [l.journalEntry.entryDate.toISOString().slice(0, 10), l.journalEntry.entryNumber, `${l.account.accountCode} ${l.account.accountName}`, l.description || l.journalEntry.description, l.journalEntry.sourceType ?? "", l.debit.toFixed(2), l.credit.toFixed(2), ...(account ? [running.toFixed(2)] : [])]
          .map(esc)
          .join(","),
      );
    }
    return { success: true, csv: rows.join("\n"), filename: `general-ledger-${account ? account.accountCode : "all"}-${from || "start"}-to-${to || "today"}.csv` };
  } catch (e) {
    console.error("exportLedgerCsv", e);
    return { success: false, error: "Could not export the ledger." };
  }
}
