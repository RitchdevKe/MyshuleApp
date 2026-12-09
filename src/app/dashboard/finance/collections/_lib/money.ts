import prisma from "@/lib/prisma";
import type { PaymentMethod, Prisma } from "@prisma/client";
import type { Actor } from "@/lib/ownership";
import { stampCreate, stampUpdate } from "@/lib/ownership";
import { LedgerError, RECLASS_SOURCE, ensureLedgerSetup, financialYearFor, postPayment, postRefund, reverseSource } from "@/lib/ledger";

/**
 * Collections money engine (server-only; imported by server actions, never by client code).
 *
 * A Payment row points to at most ONE invoice, so a receipt that covers several invoices
 * (or leaves an overpayment as credit) is saved as several Payment rows that share one
 * receipt number: the first row has the base number (RCP-2026-000012), the others get a
 * suffix (RCP-2026-000012/2 ...). Each row posts its own journal (sourceType PAYMENT,
 * sourceId = row id) so the ledger ties out to every document.
 * Overpayments are rows with status UNALLOCATED and no invoice (a credit on the student).
 */

type Tx = Prisma.TransactionClient;

export const METHODS: PaymentMethod[] = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CREDIT_CARD", "CHEQUE"];
/** Methods whose money arrives with a traceable code that must be recorded. */
export const NEEDS_REFERENCE: PaymentMethod[] = ["MOBILE_MONEY", "BANK_TRANSFER", "CHEQUE"];
export const TX_OPTS = { maxWait: 15000, timeout: 30000 };

export class MoneyError extends Error {}

export const round2 = (n: number) => Math.round(n * 100) / 100;
const str = (v: unknown) => String(v ?? "").trim();
export const receiptBase = (receiptNumber: string) => receiptNumber.split("/")[0];

/** Error text safe to show the user. */
export function userMessage(error: unknown, fallback: string) {
  if (error instanceof MoneyError || error instanceof LedgerError) return error.message;
  if ((error as any)?.code === "P2002") return "Another receipt was saved at the same moment. Please try again.";
  console.error(fallback, error);
  return fallback;
}

/**
 * Creates the chart of accounts and the financial year (both idempotent) BEFORE the money
 * transaction, so the transaction itself only does the document + journal writes.
 */
async function prepareLedger(actor: Actor, date: Date) {
  await ensureLedgerSetup(prisma, actor);
  await financialYearFor(prisma, actor, date);
}

/** Status an invoice should have for its amounts (DRAFT / CANCELLED are left alone by callers). */
export function invoiceStatusFor(totalAmount: number, amountPaid: number) {
  const balance = round2(totalAmount - amountPaid);
  if (balance <= 0) return "PAID" as const;
  if (amountPaid > 0) return "PARTIALLY_PAID" as const;
  return "UNPAID" as const;
}

/** Adds (or with a negative delta removes) money on an invoice and recomputes balance and status. */
async function applyToInvoice(tx: Tx, actor: Actor, invoiceId: string, delta: number) {
  const inv = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId: actor.tenantId } });
  if (!inv) throw new MoneyError("Invoice not found.");
  const amountPaid = Math.max(0, round2(inv.amountPaid + delta));
  const balanceDue = Math.max(0, round2(inv.totalAmount - amountPaid));
  const status = inv.status === "CANCELLED" || inv.status === "DRAFT" ? inv.status : invoiceStatusFor(inv.totalAmount, amountPaid);
  await tx.invoice.update({ where: { id: inv.id }, data: { amountPaid, balanceDue, status, ...stampUpdate(actor) } });
  return { invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, amountPaid, balanceDue, status };
}

/** Next receipt number for the school, e.g. RCP-2026-000042. */
async function nextReceiptNumber(tx: Tx, tenantId: string, date: Date) {
  const prefix = `RCP-${date.getFullYear()}-`;
  const rows = await tx.payment.findMany({
    where: { tenantId, receiptNumber: { startsWith: prefix } },
    orderBy: { receiptNumber: "desc" },
    take: 1,
    select: { receiptNumber: true },
  });
  const n = rows.length ? parseInt(receiptBase(rows[0].receiptNumber).slice(prefix.length), 10) || 0 : 0;
  return `${prefix}${String(n + 1).padStart(6, "0")}`;
}

/** Next free "/n" suffix within a receipt group. */
async function nextSuffix(tx: Tx, tenantId: string, base: string) {
  const rows = await tx.payment.findMany({ where: { tenantId, receiptNumber: { startsWith: `${base}/` } }, select: { receiptNumber: true } });
  const max = rows.reduce((m, r) => Math.max(m, parseInt(r.receiptNumber.split("/")[1], 10) || 0), 1);
  return `${base}/${max + 1}`;
}

/** Throws if another live payment of this school already used the reference. */
async function assertReferenceFree(tx: Tx, tenantId: string, reference: string, exceptBase?: string) {
  const dup = await tx.payment.findFirst({
    where: {
      tenantId,
      referenceNumber: { equals: reference, mode: "insensitive" },
      status: { notIn: ["REVERSED", "FAILED"] },
      ...(exceptBase ? { NOT: { OR: [{ receiptNumber: exceptBase }, { receiptNumber: { startsWith: `${exceptBase}/` } }] } } : {}),
    },
    select: { receiptNumber: true },
  });
  if (dup) throw new MoneyError(`Reference ${reference} was already used on receipt ${receiptBase(dup.receiptNumber)}.`);
}

export type ReceiveInput = {
  studentId?: string | null;
  /** Pay this invoice first; otherwise the student's oldest open invoices are paid first. */
  invoiceId?: string | null;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
  paymentDate?: Date;
  /** Legacy callers whose form has no reference field. */
  referenceOptional?: boolean;
};

export type ReceiveResult = {
  receiptNumber: string;
  paymentIds: string[];
  allocations: { invoiceId: string; invoiceNumber: string; amount: number; amountPaid: number; balanceDue: number; status: string }[];
  credit: number;
};

/**
 * Records money received: validates, allocates to invoices, keeps any overpayment as credit,
 * and posts a journal per row, all in one transaction.
 */
export async function receivePayment(actor: Actor, input: ReceiveInput): Promise<ReceiveResult> {
  const amount = round2(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new MoneyError("Enter an amount greater than zero.");
  if (!METHODS.includes(input.paymentMethod)) throw new MoneyError("Select a payment method.");
  const reference = str(input.referenceNumber) || null;
  if (!reference && NEEDS_REFERENCE.includes(input.paymentMethod) && !input.referenceOptional) {
    const what = input.paymentMethod === "MOBILE_MONEY" ? "M-Pesa transaction code" : input.paymentMethod === "CHEQUE" ? "cheque number" : "bank reference";
    throw new MoneyError(`Enter the ${what}.`);
  }
  if (reference && reference.length > 60) throw new MoneyError("The reference is too long.");
  const notes = str(input.notes).slice(0, 500) || null;
  const paymentDate = input.paymentDate ?? new Date();
  if (paymentDate.getTime() > Date.now() + 5 * 60 * 1000) throw new MoneyError("The payment date can't be in the future.");

  await prepareLedger(actor, paymentDate);
  return prisma.$transaction(async (tx) => {
    let studentId = input.studentId || null;
    let chosen = null as null | { id: string; studentId: string };
    if (input.invoiceId) {
      const inv = await tx.invoice.findFirst({ where: { id: input.invoiceId, tenantId: actor.tenantId }, select: { id: true, studentId: true, status: true } });
      if (!inv) throw new MoneyError("Invoice not found.");
      if (inv.status === "CANCELLED" || inv.status === "DRAFT") throw new MoneyError("This invoice isn't open for payments.");
      if (studentId && studentId !== inv.studentId) throw new MoneyError("That invoice belongs to a different student.");
      studentId = inv.studentId;
      chosen = inv;
    }
    let studentName: string | undefined;
    if (studentId) {
      const st = await tx.student.findFirst({ where: { id: studentId, tenantId: actor.tenantId }, select: { firstName: true, lastName: true } });
      if (!st) throw new MoneyError("Student not found.");
      studentName = `${st.firstName} ${st.lastName}`;
    }
    if (reference) await assertReferenceFree(tx, actor.tenantId, reference);

    // Plan the allocation: chosen invoice first, then oldest open invoices of the student.
    const open = studentId
      ? await tx.invoice.findMany({
          where: { tenantId: actor.tenantId, studentId, balanceDue: { gt: 0 }, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
          orderBy: [{ dueDate: "asc" }, { issueDate: "asc" }],
          select: { id: true, balanceDue: true },
        })
      : [];
    if (chosen && !open.some((i) => i.id === chosen!.id)) throw new MoneyError("This invoice is already fully paid.");
    const ordered = chosen ?[...open.filter((i) => i.id === chosen!.id), ...open.filter((i) => i.id !== chosen!.id)] : open;
    // With a chosen invoice, only that invoice is paid; the rest stays as credit to allocate later.
    const targets = chosen ? ordered.slice(0, 1) : ordered;
    let left = amount;
    const plan: { invoiceId: string | null; amount: number }[] = [];
    for (const inv of targets) {
      if (left <= 0) break;
      const take = round2(Math.min(left, inv.balanceDue));
      if (take > 0) { plan.push({ invoiceId: inv.id, amount: take }); left = round2(left - take); }
    }
    if (left > 0) plan.push({ invoiceId: null, amount: left });

    const base = await nextReceiptNumber(tx, actor.tenantId, paymentDate);
    const result: ReceiveResult = { receiptNumber: base, paymentIds: [], allocations: [], credit: 0 };
    for (let i = 0; i < plan.length; i++) {
      const piece = plan[i];
      const receiptNumber = i === 0 ? base : `${base}/${i + 1}`;
      const pay = await tx.payment.create({
        data: {
          tenantId: actor.tenantId,
          ...stampCreate(actor),
          recordedById: actor.userId,
          receiptNumber,
          amount: piece.amount,
          paymentDate,
          paymentMethod: input.paymentMethod,
          referenceNumber: reference,
          notes,
          studentId,
          invoiceId: piece.invoiceId,
          status: piece.invoiceId ? "ALLOCATED" : "UNALLOCATED",
        },
      });
      await postPayment(tx, actor, { id: pay.id, receiptNumber, paymentDate, amount: piece.amount, paymentMethod: input.paymentMethod, studentName, unallocated: !piece.invoiceId });
      result.paymentIds.push(pay.id);
      if (piece.invoiceId) {
        const r = await applyToInvoice(tx, actor, piece.invoiceId, piece.amount);
        result.allocations.push({ ...r, amount: piece.amount });
      } else {
        result.credit = piece.amount;
      }
    }
    return result;
  }, TX_OPTS);
}

/**
 * Allocates an UNALLOCATED payment row to an invoice. If the row is bigger than the invoice
 * balance it is split: the allocated part keeps the row, the rest becomes a new UNALLOCATED
 * row in the same receipt group. The credit's posting (Cr Fees in Advance) is reversed and
 * re-posted: the allocated part against Fees Receivable, any rest again as Fees in Advance.
 * A legacy overpayment reclassification on this payment is reversed as well.
 */
export async function allocateUnallocated(actor: Actor, paymentId: string, invoiceId: string) {
  await prepareLedger(actor, new Date());
  return prisma.$transaction(async (tx) => {
    const pay = await tx.payment.findFirst({ where: { id: paymentId, tenantId: actor.tenantId }, include: { student: { select: { firstName: true, lastName: true } } } });
    if (!pay) throw new MoneyError("Payment not found.");
    if (pay.status !== "UNALLOCATED" || pay.invoiceId) throw new MoneyError("This payment is already allocated.");
    const refunded = await tx.refund.aggregate({ where: { tenantId: actor.tenantId, paymentId: pay.id }, _sum: { amount: true } });
    if ((refunded._sum.amount || 0) > 0) throw new MoneyError("Part of this payment was refunded, so it can't be allocated.");
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId: actor.tenantId }, include: { student: { select: { firstName: true, lastName: true } } } });
    if (!inv) throw new MoneyError("Invoice not found.");
    if (inv.status !== "UNPAID" && inv.status !== "PARTIALLY_PAID") throw new MoneyError(`Invoice ${inv.invoiceNumber} has nothing to pay (status ${inv.status}).`);
    if (pay.studentId && pay.studentId !== inv.studentId) throw new MoneyError("That invoice belongs to a different student.");
    if (inv.balanceDue <= 0) throw new MoneyError(`Invoice ${inv.invoiceNumber} is already paid.`);

    const take = round2(Math.min(pay.amount, inv.balanceDue));
    const rest = round2(pay.amount - take);
    const studentName = `${inv.student.firstName} ${inv.student.lastName}`;
    await tx.payment.update({
      where: { id: pay.id },
      data: { invoiceId: inv.id, studentId: inv.studentId, status: "ALLOCATED", amount: take, ...stampUpdate(actor) },
    });
    let restRow: { id: string; receiptNumber: string } | null = null;
    if (rest > 0) {
      const receiptNumber = await nextSuffix(tx, actor.tenantId, receiptBase(pay.receiptNumber));
      restRow = await tx.payment.create({
        data: {
          tenantId: actor.tenantId,
          ...stampCreate(actor),
          recordedById: actor.userId,
          receiptNumber,
          amount: rest,
          paymentDate: pay.paymentDate,
          paymentMethod: pay.paymentMethod,
          referenceNumber: pay.referenceNumber,
          notes: pay.notes,
          studentId: inv.studentId,
          status: "UNALLOCATED",
        },
        select: { id: true, receiptNumber: true },
      });
    }
    // Re-post so each row's journal matches its amount and account.
    await reverseSource(tx, actor, "PAYMENT", pay.id, `allocated to ${inv.invoiceNumber}`);
    await reverseSource(tx, actor, RECLASS_SOURCE, pay.id, `allocated to ${inv.invoiceNumber}`);
    const base = { paymentDate: pay.paymentDate, paymentMethod: pay.paymentMethod, studentName };
    await postPayment(tx, actor, { ...base, id: pay.id, receiptNumber: pay.receiptNumber, amount: take });
    if (restRow) await postPayment(tx, actor, { ...base, id: restRow.id, receiptNumber: restRow.receiptNumber, amount: rest, unallocated: true });
    const r = await applyToInvoice(tx, actor, inv.id, take);
    return { allocated: take, remaining: rest, remainingReceipt: restRow?.receiptNumber ?? null, invoice: r };
  }, TX_OPTS);
}

/** Refunds part or all of a payment row. Never more than paid minus earlier refunds. */
export async function refundPayment(actor: Actor, paymentId: string, amountIn: number, reasonIn: string) {
  const amount = round2(Number(amountIn));
  if (!Number.isFinite(amount) || amount <= 0) throw new MoneyError("Enter a refund amount greater than zero.");
  const reason = str(reasonIn).slice(0, 500);
  if (!reason) throw new MoneyError("Give a reason for the refund.");
  await prepareLedger(actor, new Date());
  return prisma.$transaction(async (tx) => {
    const pay = await tx.payment.findFirst({ where: { id: paymentId, tenantId: actor.tenantId } });
    if (!pay) throw new MoneyError("Payment not found.");
    if (pay.status === "REVERSED" || pay.status === "FAILED") throw new MoneyError(`This payment is ${pay.status.toLowerCase()} and can't be refunded.`);
    const prior = await tx.refund.aggregate({ where: { tenantId: actor.tenantId, paymentId: pay.id }, _sum: { amount: true } });
    const refundable = round2(pay.amount - (prior._sum.amount || 0));
    if (refundable <= 0) throw new MoneyError("This payment has already been fully refunded.");
    if (amount > refundable) throw new MoneyError(`You can refund at most KES ${refundable.toLocaleString("en-KE")} on ${pay.receiptNumber}.`);

    const refundDate = new Date();
    const refund = await tx.refund.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), paymentId: pay.id, amount, reason, refundDate, recordedById: actor.userId },
    });
    await postRefund(tx, actor, { id: refund.id, refundDate, amount, paymentMethod: pay.paymentMethod, receiptNumber: pay.receiptNumber, reason, fromAdvance: !pay.invoiceId });
    const fully = round2(refundable - amount) <= 0;
    await tx.payment.update({ where: { id: pay.id }, data: { ...(fully ? { status: "REFUNDED" as const } : {}), ...stampUpdate(actor) } });
    // Money given back on an allocated payment re-opens that invoice by the same amount.
    const invoice = pay.invoiceId ? await applyToInvoice(tx, actor, pay.invoiceId, -amount) : null;
    return { refundId: refund.id, receiptNumber: pay.receiptNumber, amount, fully, invoice };
  }, TX_OPTS);
}

/**
 * Reverses a whole receipt (wrong entry): every row in the receipt group gets status REVERSED,
 * its journals are reversed and the invoices get their balances back.
 */
export async function reverseReceipt(actor: Actor, paymentId: string, reasonIn: string) {
  const reason = str(reasonIn).slice(0, 300);
  if (!reason) throw new MoneyError("Give a reason for the reversal.");
  await prepareLedger(actor, new Date());
  return prisma.$transaction(async (tx) => {
    const pay = await tx.payment.findFirst({ where: { id: paymentId, tenantId: actor.tenantId } });
    if (!pay) throw new MoneyError("Payment not found.");
    const base = receiptBase(pay.receiptNumber);
    const rows = await tx.payment.findMany({
      where: { tenantId: actor.tenantId, OR: [{ receiptNumber: base }, { receiptNumber: { startsWith: `${base}/` } }] },
      include: { _count: { select: { refunds: true } } },
    });
    const live = rows.filter((r) => r.status !== "REVERSED");
    if (!live.length) throw new MoneyError(`Receipt ${base} is already reversed.`);
    if (live.some((r) => r._count.refunds > 0)) throw new MoneyError(`Receipt ${base} has refunds, so it can't be reversed.`);
    const invoices: Awaited<ReturnType<typeof applyToInvoice>>[] = [];
    for (const r of live) {
      await tx.payment.update({ where: { id: r.id }, data: { status: "REVERSED", ...stampUpdate(actor) } });
      await reverseSource(tx, actor, "PAYMENT", r.id, `receipt ${r.receiptNumber} reversed: ${reason}`);
      await reverseSource(tx, actor, RECLASS_SOURCE, r.id, `receipt ${r.receiptNumber} reversed: ${reason}`);
      if (r.invoiceId) invoices.push(await applyToInvoice(tx, actor, r.invoiceId, -r.amount));
    }
    return { receiptNumber: base, rows: live.length, amount: round2(live.reduce((s, r) => s + r.amount, 0)), invoices };
  }, TX_OPTS);
}
