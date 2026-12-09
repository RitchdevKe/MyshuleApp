"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import type { PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import { audit, getActor, userNames } from "@/lib/ownership";
import { METHODS, receiptBase, receivePayment, reverseReceipt, round2, userMessage } from "../_lib/money";

const PATHS = [
  "/dashboard/finance/collections/payments-receipts",
  "/dashboard/finance/collections/payment-allocation",
  "/dashboard/finance/collections/refunds-reversals",
  "/dashboard/finance/collections/debt-collection",
  "/dashboard/registration/parents/finance",
];
const revalidateAll = () => PATHS.forEach((p) => revalidatePath(p));
const STATUSES: PaymentStatus[] = ["ALLOCATED", "UNALLOCATED", "REFUNDED", "REVERSED", "FAILED"];

export type PaymentFilters = { q?: string; method?: string; status?: string; from?: string; to?: string };

export type PaymentRow = {
  id: string;
  receiptNumber: string;
  receiptBase: string;
  paymentDate: string;
  amount: number;
  refunded: number;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  referenceNumber: string | null;
  studentName: string | null;
  admissionNumber: string | null;
  invoiceNumber: string | null;
  recordedBy: string;
};

function dayStart(s?: string) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  return new Date(`${s}T00:00:00`);
}

export async function listPayments(filters: PaymentFilters = {}): Promise<{ rows: PaymentRow[]; total: number; limit: number }> {
  const actor = await getActor();
  const where: Prisma.PaymentWhereInput = { tenantId: actor.tenantId };
  if (filters.method && METHODS.includes(filters.method as PaymentMethod)) where.paymentMethod = filters.method as PaymentMethod;
  if (filters.status && STATUSES.includes(filters.status as PaymentStatus)) where.status = filters.status as PaymentStatus;
  const from = dayStart(filters.from);
  const toStart = dayStart(filters.to);
  if (from || toStart) {
    where.paymentDate = {
      ...(from ? { gte: from } : {}),
      ...(toStart ? { lt: new Date(toStart.getTime() + 86400000) } : {}),
    };
  }
  const q = String(filters.q ?? "").trim();
  if (q) {
    const words = q.split(/\s+/).filter(Boolean);
    where.OR = [
      { receiptNumber: { contains: q, mode: "insensitive" } },
      { referenceNumber: { contains: q, mode: "insensitive" } },
      { invoice: { invoiceNumber: { contains: q, mode: "insensitive" } } },
      { student: { admissionNumber: { contains: q, mode: "insensitive" } } },
      { student: { AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: "insensitive" as const } }, { lastName: { contains: w, mode: "insensitive" as const } }] })) } },
    ];
  }
  const limit = 300;
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: [{ paymentDate: "desc" }, { receiptNumber: "asc" }],
      take: limit,
      include: {
        student: { select: { firstName: true, lastName: true, admissionNumber: true } },
        invoice: { select: { invoiceNumber: true } },
        refunds: { select: { amount: true } },
      },
    }),
    prisma.payment.count({ where }),
  ]);
  const names = await userNames(actor.tenantId, rows.map((r) => r.createdById || r.recordedById));
  return {
    total,
    limit,
    rows: rows.map((r) => ({
      id: r.id,
      receiptNumber: r.receiptNumber,
      receiptBase: receiptBase(r.receiptNumber),
      paymentDate: r.paymentDate.toISOString(),
      amount: r.amount,
      refunded: round2(r.refunds.reduce((s, x) => s + x.amount, 0)),
      paymentMethod: r.paymentMethod,
      status: r.status,
      referenceNumber: r.referenceNumber,
      studentName: r.student ? `${r.student.firstName} ${r.student.lastName}` : null,
      admissionNumber: r.student?.admissionNumber ?? null,
      invoiceNumber: r.invoice?.invoiceNumber ?? null,
      recordedBy: names.get(r.createdById || r.recordedById) ?? "Unknown",
    })),
  };
}

export async function getPaymentStats() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const live = { notIn: ["REVERSED", "FAILED"] as PaymentStatus[] };
  const [todays, mpesa, unallocated, refunds] = await Promise.all([
    prisma.payment.aggregate({ where: { tenantId, status: live, paymentDate: { gte: today } }, _sum: { amount: true }, _count: true }),
    prisma.payment.aggregate({ where: { tenantId, status: live, paymentMethod: "MOBILE_MONEY", paymentDate: { gte: monthStart } }, _sum: { amount: true } }),
    prisma.payment.aggregate({ where: { tenantId, status: "UNALLOCATED" }, _sum: { amount: true }, _count: true }),
    prisma.refund.aggregate({ where: { tenantId, payment: { status: "UNALLOCATED" } }, _sum: { amount: true } }),
  ]);
  return {
    todaysCollections: todays._sum.amount || 0,
    todaysCount: todays._count,
    mpesaMonth: mpesa._sum.amount || 0,
    unallocatedFunds: round2((unallocated._sum.amount || 0) - (refunds._sum.amount || 0)),
    unallocatedCount: unallocated._count,
  };
}

/** Students of this school matching a name or admission number, with their outstanding balance. */
export async function searchStudents(query: string) {
  const actor = await getActor();
  const q = String(query ?? "").trim();
  if (q.length < 2) return [];
  const words = q.split(/\s+/).filter(Boolean);
  const students = await prisma.student.findMany({
    where: {
      tenantId: actor.tenantId,
      OR: [
        { admissionNumber: { contains: q, mode: "insensitive" } },
        { AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: "insensitive" as const } }, { lastName: { contains: w, mode: "insensitive" as const } }] })) },
      ],
    },
    take: 15,
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    select: {
      id: true, firstName: true, lastName: true, admissionNumber: true,
      invoices: { where: { status: { in: ["UNPAID", "PARTIALLY_PAID"] } }, select: { balanceDue: true } },
    },
  });
  return students.map((s) => ({
    id: s.id,
    name: `${s.firstName} ${s.lastName}`,
    admissionNumber: s.admissionNumber,
    balance: round2(s.invoices.reduce((t, i) => t + i.balanceDue, 0)),
  }));
}

/** The student's open invoices, oldest first (the order payments are applied in). */
export async function getStudentInvoices(studentId: string) {
  const actor = await getActor();
  const invoices = await prisma.invoice.findMany({
    where: { tenantId: actor.tenantId, studentId, status: { in: ["UNPAID", "PARTIALLY_PAID"] }, balanceDue: { gt: 0 } },
    orderBy: [{ dueDate: "asc" }, { issueDate: "asc" }],
    select: { id: true, invoiceNumber: true, dueDate: true, totalAmount: true, amountPaid: true, balanceDue: true, status: true, academicTerm: { select: { name: true } } },
  });
  return invoices.map((i) => ({ ...i, dueDate: i.dueDate.toISOString(), term: i.academicTerm?.name ?? "" }));
}

export async function createPayment(data: {
  studentId?: string;
  invoiceId?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  notes?: string;
  paymentDate?: string;
}) {
  try {
    const actor = await getActor();
    let paymentDate: Date | undefined;
    if (data.paymentDate) {
      const d = dayStart(data.paymentDate);
      if (!d) return { success: false as const, error: "Enter a valid payment date." };
      const now = new Date();
      // Keep the time of day for today's receipts; past dates are recorded at noon.
      paymentDate = d.toDateString() === now.toDateString() ? now : new Date(d.getTime() + 12 * 3600000);
    }
    const res = await receivePayment(actor, {
      studentId: data.studentId || null,
      invoiceId: data.invoiceId || null,
      amount: Number(data.amount),
      paymentMethod: data.paymentMethod,
      referenceNumber: data.referenceNumber,
      notes: data.notes,
      paymentDate,
    });
    await audit(actor, "CREATE", "Payment", res.paymentIds[0], {
      receiptNumber: res.receiptNumber,
      amount: Number(data.amount),
      method: data.paymentMethod,
      rows: res.paymentIds.length,
      allocations: res.allocations.map((a) => ({ invoice: a.invoiceNumber, amount: a.amount })),
      credit: res.credit,
    });
    revalidateAll();
    return { success: true as const, ...res };
  } catch (error) {
    return { success: false as const, error: userMessage(error, "Failed to record the payment.") };
  }
}

/** Everything needed to show or print one receipt (all rows that share the receipt number). */
export async function getReceipt(receiptNumber: string) {
  const actor = await getActor();
  const base = receiptBase(String(receiptNumber ?? ""));
  const rows = await prisma.payment.findMany({
    where: { tenantId: actor.tenantId, OR: [{ receiptNumber: base }, { receiptNumber: { startsWith: `${base}/` } }] },
    orderBy: { receiptNumber: "asc" },
    include: {
      student: { select: { firstName: true, lastName: true, admissionNumber: true } },
      invoice: { select: { invoiceNumber: true, balanceDue: true, totalAmount: true } },
      refunds: { select: { amount: true, refundDate: true, reason: true } },
    },
  });
  if (!rows.length) return null;
  const tenant = await prisma.tenant.findUnique({ where: { id: actor.tenantId }, select: { name: true, address: true, motto: true } });
  const first = rows[0];
  const names = await userNames(actor.tenantId, [first.createdById || first.recordedById]);
  const outstanding = first.studentId
    ? await prisma.invoice.aggregate({ where: { tenantId: actor.tenantId, studentId: first.studentId, status: { in: ["UNPAID", "PARTIALLY_PAID"] } }, _sum: { balanceDue: true } })
    : null;
  return {
    school: tenant?.name ?? "",
    address: tenant?.address ?? "",
    motto: tenant?.motto ?? "",
    receiptNumber: base,
    paymentDate: first.paymentDate.toISOString(),
    paymentMethod: first.paymentMethod,
    referenceNumber: first.referenceNumber,
    notes: first.notes,
    studentName: first.student ? `${first.student.firstName} ${first.student.lastName}` : null,
    admissionNumber: first.student?.admissionNumber ?? null,
    recordedBy: names.get(first.createdById || first.recordedById) ?? "Unknown",
    total: round2(rows.reduce((s, r) => s + r.amount, 0)),
    reversed: rows.every((r) => r.status === "REVERSED"),
    outstanding: outstanding ? round2(outstanding._sum.balanceDue || 0) : null,
    lines: rows.map((r) => ({
      id: r.id,
      receiptNumber: r.receiptNumber,
      amount: r.amount,
      status: r.status,
      invoiceNumber: r.invoice?.invoiceNumber ?? null,
      invoiceBalance: r.invoice?.balanceDue ?? null,
      refunded: round2(r.refunds.reduce((s, x) => s + x.amount, 0)),
    })),
  };
}

/** Reverses a whole receipt entered by mistake. */
export async function reversePayment(paymentId: string, reason: string) {
  try {
    const actor = await getActor();
    const res = await reverseReceipt(actor, paymentId, reason);
    await audit(actor, "REVERSE", "Payment", paymentId, { receiptNumber: res.receiptNumber, amount: res.amount, rows: res.rows, reason: String(reason).slice(0, 300) });
    revalidateAll();
    return { success: true as const, ...res };
  } catch (error) {
    return { success: false as const, error: userMessage(error, "Failed to reverse the payment.") };
  }
}
