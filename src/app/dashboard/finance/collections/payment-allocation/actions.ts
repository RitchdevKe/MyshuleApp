"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { audit, getActor } from "@/lib/ownership";
import { allocateUnallocated, round2, userMessage } from "../_lib/money";

export async function getUnallocatedPayments() {
  const actor = await getActor();
  const rows = await prisma.payment.findMany({
    where: { tenantId: actor.tenantId, status: "UNALLOCATED", invoiceId: null },
    orderBy: { paymentDate: "desc" },
    include: {
      student: { select: { id: true, firstName: true, lastName: true, admissionNumber: true } },
      refunds: { select: { amount: true } },
    },
  });
  const payments = rows.map((p) => {
    const refunded = round2(p.refunds.reduce((s, r) => s + r.amount, 0));
    return {
      id: p.id,
      receiptNumber: p.receiptNumber,
      referenceNumber: p.referenceNumber,
      paymentMethod: p.paymentMethod,
      paymentDate: p.paymentDate.toISOString(),
      notes: p.notes,
      amount: p.amount,
      refunded,
      available: round2(p.amount - refunded),
      student: p.student ? { id: p.student.id, name: `${p.student.firstName} ${p.student.lastName}`, admissionNumber: p.student.admissionNumber } : null,
    };
  });
  const totalUnallocated = round2(payments.reduce((sum, p) => sum + p.available, 0));
  return { payments, totalUnallocated };
}

export async function allocatePayment(paymentId: string, invoiceId: string) {
  try {
    if (!invoiceId) return { success: false as const, error: "Choose an invoice." };
    const actor = await getActor();
    const res = await allocateUnallocated(actor, paymentId, invoiceId);
    await audit(actor, "ALLOCATE", "Payment", paymentId, {
      invoice: res.invoice.invoiceNumber, allocated: res.allocated, remaining: res.remaining, remainingReceipt: res.remainingReceipt,
    });
    ["/dashboard/finance/collections/payment-allocation", "/dashboard/finance/collections/payments-receipts", "/dashboard/finance/collections/debt-collection", "/dashboard/registration/parents/finance"].forEach((p) => revalidatePath(p));
    return { success: true as const, ...res };
  } catch (error) {
    return { success: false as const, error: userMessage(error, "Failed to allocate the payment.") };
  }
}
