"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { audit, getActor, userNames } from "@/lib/ownership";
import { receiptBase, refundPayment, round2, userMessage } from "../_lib/money";

export async function getRefunds() {
  const actor = await getActor();
  const refunds = await prisma.refund.findMany({
    where: { tenantId: actor.tenantId },
    include: { payment: { include: { student: { select: { firstName: true, lastName: true, admissionNumber: true } }, invoice: { select: { invoiceNumber: true } } } } },
    orderBy: { refundDate: "desc" },
    take: 300,
  });
  const names = await userNames(actor.tenantId, refunds.map((r) => r.createdById || r.recordedById));
  return refunds.map((r) => ({
    id: r.id,
    refundDate: r.refundDate.toISOString(),
    amount: r.amount,
    reason: r.reason,
    receiptNumber: r.payment.receiptNumber,
    paymentMethod: r.payment.paymentMethod,
    invoiceNumber: r.payment.invoice?.invoiceNumber ?? null,
    studentName: r.payment.student ? `${r.payment.student.firstName} ${r.payment.student.lastName}` : null,
    admissionNumber: r.payment.student?.admissionNumber ?? null,
    recordedBy: names.get(r.createdById || r.recordedById) ?? "Unknown",
  }));
}

export async function getReversals() {
  const actor = await getActor();
  const rows = await prisma.payment.findMany({
    where: { tenantId: actor.tenantId, status: "REVERSED" },
    include: { student: { select: { firstName: true, lastName: true, admissionNumber: true } }, invoice: { select: { invoiceNumber: true } } },
    orderBy: { paymentDate: "desc" },
    take: 300,
  });
  // Who reversed it and why comes from the audit log.
  const logs = await prisma.auditLog.findMany({
    where: { tenantId: actor.tenantId, entityName: "Payment", action: "REVERSE" },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const byReceipt = new Map<string, { reason: string; at: string; userId: string }>();
  logs.forEach((l) => {
    const d = l.details as any;
    if (d?.receiptNumber && !byReceipt.has(d.receiptNumber)) byReceipt.set(d.receiptNumber, { reason: d.reason ?? "", at: l.createdAt.toISOString(), userId: l.userId });
  });
  const names = await userNames(actor.tenantId, [...rows.map((r) => r.updatedById), ...Array.from(byReceipt.values()).map((v) => v.userId)]);
  return rows
    .map((r) => {
      const log = byReceipt.get(receiptBase(r.receiptNumber));
      return {
        id: r.id,
        receiptNumber: r.receiptNumber,
        paymentDate: r.paymentDate.toISOString(),
        amount: r.amount,
        invoiceNumber: r.invoice?.invoiceNumber ?? null,
        studentName: r.student ? `${r.student.firstName} ${r.student.lastName}` : null,
        reason: log?.reason ?? "",
        reversedAt: log?.at ?? "",
        reversedBy: names.get(log?.userId || r.updatedById || "") ?? "Unknown",
      };
    })
    .sort((a, b) => (b.reversedAt || "").localeCompare(a.reversedAt || ""));
}

/** Payments that can still be refunded or reversed, matching a receipt, reference, invoice or student. */
export async function findPayments(query: string) {
  const actor = await getActor();
  const q = String(query ?? "").trim();
  if (q.length < 2) return [];
  const words = q.split(/\s+/).filter(Boolean);
  const where: Prisma.PaymentWhereInput = {
    tenantId: actor.tenantId,
    status: { in: ["ALLOCATED", "UNALLOCATED"] },
    OR: [
      { receiptNumber: { contains: q, mode: "insensitive" } },
      { referenceNumber: { contains: q, mode: "insensitive" } },
      { invoice: { invoiceNumber: { contains: q, mode: "insensitive" } } },
      { student: { admissionNumber: { contains: q, mode: "insensitive" } } },
      { student: { AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: "insensitive" as const } }, { lastName: { contains: w, mode: "insensitive" as const } }] })) } },
    ],
  };
  const rows = await prisma.payment.findMany({
    where,
    orderBy: { paymentDate: "desc" },
    take: 20,
    include: { student: { select: { firstName: true, lastName: true, admissionNumber: true } }, invoice: { select: { invoiceNumber: true } }, refunds: { select: { amount: true } } },
  });
  return rows.map((p) => {
    const refunded = round2(p.refunds.reduce((s, r) => s + r.amount, 0));
    return {
      id: p.id,
      receiptNumber: p.receiptNumber,
      paymentDate: p.paymentDate.toISOString(),
      amount: p.amount,
      refunded,
      refundable: round2(p.amount - refunded),
      status: p.status,
      paymentMethod: p.paymentMethod,
      referenceNumber: p.referenceNumber,
      invoiceNumber: p.invoice?.invoiceNumber ?? null,
      studentName: p.student ? `${p.student.firstName} ${p.student.lastName}` : null,
      admissionNumber: p.student?.admissionNumber ?? null,
    };
  });
}

/** Kept for older callers: recent refundable payments. */
export async function getPayments() {
  const actor = await getActor();
  return prisma.payment.findMany({
    where: { tenantId: actor.tenantId, status: { in: ["ALLOCATED", "UNALLOCATED"] } },
    include: { student: true },
    orderBy: { paymentDate: "desc" },
    take: 50,
  });
}

export async function processRefund(data: { paymentId: string; amount: number; reason: string }) {
  try {
    const actor = await getActor();
    const res = await refundPayment(actor, data.paymentId, data.amount, data.reason);
    await audit(actor, "CREATE", "Refund", res.refundId, {
      paymentId: data.paymentId, receiptNumber: res.receiptNumber, amount: res.amount, fully: res.fully, invoice: res.invoice?.invoiceNumber ?? null,
    });
    ["/dashboard/finance/collections/refunds-reversals", "/dashboard/finance/collections/payments-receipts", "/dashboard/finance/collections/debt-collection", "/dashboard/finance/collections/payment-allocation", "/dashboard/registration/parents/finance"].forEach((p) => revalidatePath(p));
    return { success: true as const, ...res };
  } catch (error) {
    return { success: false as const, error: userMessage(error, "Failed to process the refund.") };
  }
}
