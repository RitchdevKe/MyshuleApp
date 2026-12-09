"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export async function getStudents() {
  const tenantId = await requireTenantId();
  return prisma.student.findMany({
    where: { tenantId },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

export type Transaction = {
  id: string;
  date: string;
  type: "INVOICE" | "PAYMENT" | "REFUND" | "REVERSAL" | "CANCELLED" | "CORRECTION";
  description: string;
  debit: number;
  credit: number;
  ref: string;
  balance: number;
};

export type Statement = {
  student: { name: string; admissionNumber: string } | null;
  opening: number;
  lines: Transaction[];
  closing: number;
  invoiceBalanceDue: number;
  unallocatedCredit: number;
  corrections: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Statement of account. Charges are the invoice totals (after discount and adjustments); credits are the receipts
 * on file; refunds and reversed receipts add back. If an invoice's recorded balance (Invoice.balanceDue) differs from
 * what its receipts imply, a flagged CORRECTION line shows the difference, so the closing balance always equals the
 * sum of the student's invoice balances less any unallocated credit.
 */
export async function getStudentStatement(studentId: string, from?: string, to?: string): Promise<Statement> {
  const tenantId = await requireTenantId();
  const student = await prisma.student.findFirst({ where: { id: studentId, tenantId }, select: { id: true, firstName: true, lastName: true, admissionNumber: true } });
  if (!student) return { student: null, opening: 0, lines: [], closing: 0, invoiceBalanceDue: 0, unallocatedCredit: 0, corrections: 0 };

  const [invoices, unallocated] = await Promise.all([
    prisma.invoice.findMany({
      where: { tenantId, studentId },
      include: { payments: { include: { refunds: true } }, academicTerm: { select: { name: true } } },
      orderBy: { issueDate: "asc" },
    }),
    prisma.payment.findMany({ where: { tenantId, studentId, invoiceId: null }, include: { refunds: true } }),
  ]);

  type Ev = Omit<Transaction, "balance"> & { at: Date; seq: number };
  const events: Ev[] = [];
  let seq = 0;
  const addPayment = (p: (typeof unallocated)[number], label: string) => {
    if (p.status === "FAILED") return 0;
    events.push({ id: p.id, at: p.paymentDate, date: "", seq: seq++, type: "PAYMENT", description: `Payment ${label} (${p.paymentMethod.replace("_", " ").toLowerCase()})`, debit: 0, credit: p.amount, ref: p.receiptNumber });
    let net = p.amount;
    if (p.status === "REVERSED") {
      events.push({ id: `${p.id}-rev`, at: p.paymentDate, date: "", seq: seq++, type: "REVERSAL", description: `Receipt ${p.receiptNumber} reversed`, debit: p.amount, credit: 0, ref: p.receiptNumber });
      net = 0;
    }
    for (const rf of p.refunds) {
      events.push({ id: rf.id, at: rf.refundDate, date: "", seq: seq++, type: "REFUND", description: `Refund${rf.reason ? `: ${rf.reason}` : ""}`, debit: rf.amount, credit: 0, ref: p.receiptNumber });
      net -= rf.amount;
    }
    return net;
  };

  let invoiceBalanceDue = 0;
  let corrections = 0;
  for (const inv of invoices) {
    const discountNote = inv.discount > 0 ? ` (charges ${inv.subTotal.toLocaleString()} less discount ${inv.discount.toLocaleString()})` : "";
    events.push({ id: inv.id, at: inv.issueDate, date: "", seq: seq++, type: "INVOICE", description: `Invoice ${inv.invoiceNumber}${inv.academicTerm ? ` - ${inv.academicTerm.name}` : ""}${discountNote}`, debit: inv.totalAmount, credit: 0, ref: inv.invoiceNumber });
    let paidNet = 0;
    let lastAt = inv.issueDate;
    for (const p of inv.payments) {
      paidNet += addPayment(p, `on ${inv.invoiceNumber}`);
      if (p.paymentDate > lastAt) lastAt = p.paymentDate;
    }
    if (inv.status === "CANCELLED") {
      const open = r2(inv.totalAmount - paidNet);
      if (open !== 0) events.push({ id: `${inv.id}-cxl`, at: lastAt, date: "", seq: seq++, type: "CANCELLED", description: `Invoice ${inv.invoiceNumber} cancelled`, debit: open < 0 ? -open : 0, credit: open > 0 ? open : 0, ref: inv.invoiceNumber });
      continue;
    }
    invoiceBalanceDue += inv.balanceDue;
    const diff = r2(inv.totalAmount - paidNet - inv.balanceDue);
    if (diff !== 0) {
      corrections++;
      events.push({
        id: `${inv.id}-fix`, at: lastAt, date: "", seq: seq++, type: "CORRECTION",
        description: `Receipts on file differ from the amount paid recorded on ${inv.invoiceNumber} (paid ${inv.amountPaid.toLocaleString()}); balance per invoice applied`,
        debit: diff < 0 ? -diff : 0, credit: diff > 0 ? diff : 0, ref: inv.invoiceNumber,
      });
    }
  }
  let unallocatedCredit = 0;
  for (const p of unallocated) unallocatedCredit += addPayment(p, "(unallocated)");

  events.sort((a, b) => a.at.getTime() - b.at.getTime() || a.seq - b.seq);
  const fromD = from ? new Date(from) : null;
  const toD = to ? new Date(`${to}T23:59:59`) : null;
  let balance = 0;
  let opening = 0;
  const lines: Transaction[] = [];
  for (const e of events) {
    balance = r2(balance + e.debit - e.credit);
    if (fromD && e.at < fromD) {
      opening = balance;
      continue;
    }
    if (toD && e.at > toD) continue;
    const { at, seq: _s, ...rest } = e;
    lines.push({ ...rest, date: at.toISOString(), balance });
  }
  const closing = lines.length ? lines[lines.length - 1].balance : opening;
  return {
    student: { name: `${student.firstName} ${student.lastName}`, admissionNumber: student.admissionNumber },
    opening,
    lines,
    closing,
    invoiceBalanceDue: r2(invoiceBalanceDue),
    unallocatedCredit: r2(unallocatedCredit),
    corrections,
  };
}
