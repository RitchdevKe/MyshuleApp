"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { audit, getActor, stampUpdate, userNames } from "@/lib/ownership";
import { reverseSource } from "@/lib/ledger";
import { BillingError, errorMessage, FEES_PATHS, invoiceStatusFor, postInvoiceAdjustment, round2, TX_OPTS, withRetry } from "../_shared/billing";

const revalidate = () => FEES_PATHS.forEach((p) => revalidatePath(p));

const invoiceSelect = {
  id: true,
  invoiceNumber: true,
  issueDate: true,
  subTotal: true,
  discount: true,
  totalAmount: true,
  amountPaid: true,
  balanceDue: true,
  status: true,
  student: { select: { firstName: true, lastName: true, admissionNumber: true } },
  academicTerm: { select: { name: true } },
} as const;

/** Invoices for the lookup table: newest first, optionally filtered by invoice number, student name or ADM number. */
export async function searchInvoices(query?: string) {
  const tenantId = await requireTenantId();
  const q = String(query ?? "").trim();
  const words = q.split(/\s+/).filter(Boolean);
  return prisma.invoice.findMany({
    where: {
      tenantId,
      ...(q
        ? {
            AND: words.map((w) => ({
              OR: [
                { invoiceNumber: { contains: w, mode: "insensitive" as const } },
                { student: { firstName: { contains: w, mode: "insensitive" as const } } },
                { student: { lastName: { contains: w, mode: "insensitive" as const } } },
                { student: { admissionNumber: { contains: w, mode: "insensitive" as const } } },
              ],
            })),
          }
        : {}),
    },
    select: invoiceSelect,
    orderBy: [{ issueDate: "desc" }, { invoiceNumber: "desc" }],
    take: 30,
  });
}

export async function getRecentAdjustments() {
  const tenantId = await requireTenantId();
  const rows = await prisma.invoiceItem.findMany({
    where: { invoice: { tenantId }, description: { startsWith: "Adjustment", mode: "insensitive" } },
    include: { invoice: { select: { invoiceNumber: true, student: { select: { firstName: true, lastName: true } } } } },
    take: 50,
  });
  // InvoiceItem has no date; newest audit rows give the order and who made each adjustment.
  const logs = await prisma.auditLog.findMany({
    where: { tenantId, entityName: "InvoiceItem", action: "CREATE", entityId: { in: rows.map((r) => r.id) } },
    select: { entityId: true, userId: true, createdAt: true },
  });
  const byItem = new Map(logs.map((l) => [l.entityId, l]));
  const names = await userNames(tenantId, logs.map((l) => l.userId));
  return rows
    .map((r) => {
      const log = byItem.get(r.id);
      return { ...r, createdAt: log?.createdAt?.toISOString() ?? null, addedBy: log?.userId ? names.get(log.userId) ?? null : null };
    })
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export async function createAdjustment(data: { invoiceId: string; kind: "CHARGE" | "CREDIT"; description: string; amount: number }) {
  try {
    const actor = await getActor();
    const amount = round2(Number(data.amount));
    const reason = String(data.description ?? "").trim().replace(/^adjustment:\s*/i, "");
    if (!data.invoiceId) throw new BillingError("Select an invoice.");
    if (data.kind !== "CHARGE" && data.kind !== "CREDIT") throw new BillingError("Choose a debit note (charge) or a credit note.");
    if (!reason) throw new BillingError("Enter a description for the adjustment.");
    if (!Number.isFinite(amount) || amount <= 0) throw new BillingError("Enter an amount greater than zero.");
    const delta = data.kind === "CHARGE" ? amount : -amount;

    const result = await withRetry(() => prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findFirst({ where: { id: data.invoiceId, tenantId: actor.tenantId } });
      if (!inv) throw new BillingError("Invoice not found.");
      if (inv.status === "CANCELLED") throw new BillingError(`Invoice ${inv.invoiceNumber} is cancelled and cannot be adjusted.`);
      const subTotal = round2(inv.subTotal + delta);
      const totalAmount = round2(subTotal - inv.discount);
      if (subTotal < inv.discount) throw new BillingError(`A credit of KSh ${amount.toLocaleString()} is more than the invoice charges after its discount.`);
      if (totalAmount <= 0) throw new BillingError("This credit would clear the whole invoice. Cancel the invoice instead.");
      if (totalAmount < inv.amountPaid)
        throw new BillingError(`The invoice total would fall below what has been paid (KSh ${inv.amountPaid.toLocaleString()}). Refund the payment first.`);
      const balanceDue = round2(totalAmount - inv.amountPaid);
      const item = await tx.invoiceItem.create({ data: { invoiceId: inv.id, description: `Adjustment: ${reason}`.slice(0, 200), amount: delta } });
      await tx.invoice.updateMany({
        where: { id: inv.id, tenantId: actor.tenantId },
        data: { subTotal, totalAmount, balanceDue, status: invoiceStatusFor(totalAmount, inv.amountPaid), ...stampUpdate(actor) },
      });
      const posted = await postInvoiceAdjustment(tx, actor, inv, {
        incomeDelta: delta,
        description: `${data.kind === "CHARGE" ? "debit note" : "credit note"} - ${reason}`,
      });
      return { inv, item, subTotal, totalAmount, balanceDue, posted };
    }, TX_OPTS));

    await audit(actor, "CREATE", "InvoiceItem", result.item.id, { invoiceId: result.inv.id, invoiceNumber: result.inv.invoiceNumber, amount: delta, reason });
    await audit(actor, "UPDATE", "Invoice", result.inv.id, {
      adjustment: delta,
      totalFrom: result.inv.totalAmount,
      totalTo: result.totalAmount,
      ledger: result.posted ? "posted" : "invoice not yet in ledger",
    });
    revalidate();
    return {
      success: true,
      message: `${data.kind === "CHARGE" ? "Debit" : "Credit"} note of KSh ${amount.toLocaleString()} applied to ${result.inv.invoiceNumber}. New balance KSh ${result.balanceDue.toLocaleString()}.${
        result.posted ? "" : " (This invoice is not in the ledger yet; it will be posted at its adjusted amount by Post unposted documents.)"
      }`,
      invoice: { id: result.inv.id, subTotal: result.subTotal, totalAmount: result.totalAmount, balanceDue: result.balanceDue, status: invoiceStatusFor(result.totalAmount, result.inv.amountPaid) },
    };
  } catch (error) {
    return { success: false, error: errorMessage(error, "Failed to save the adjustment.") };
  }
}

export async function cancelInvoice(invoiceId: string, reason: string) {
  try {
    const actor = await getActor();
    const why = String(reason ?? "").trim();
    if (!why) throw new BillingError("Enter a reason for cancelling the invoice.");
    const inv = await withRetry(() => prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId: actor.tenantId } });
      if (!inv) throw new BillingError("Invoice not found.");
      if (inv.status === "CANCELLED") throw new BillingError(`Invoice ${inv.invoiceNumber} is already cancelled.`);
      const live = await tx.payment.aggregate({
        where: { tenantId: actor.tenantId, invoiceId: inv.id, status: { notIn: ["REVERSED", "FAILED"] } },
        _count: { id: true },
        _sum: { amount: true },
      });
      if (inv.amountPaid > 0 || live._count.id > 0)
        throw new BillingError(
          `Invoice ${inv.invoiceNumber} has payments (KSh ${Math.max(inv.amountPaid, live._sum.amount ?? 0).toLocaleString()}). Reverse or reallocate them before cancelling.`,
        );
      await tx.invoice.updateMany({
        where: { id: inv.id, tenantId: actor.tenantId },
        data: {
          status: "CANCELLED",
          balanceDue: 0,
          notes: `${inv.notes ? `${inv.notes}\n` : ""}Cancelled ${new Date().toISOString().slice(0, 10)} by ${actor.name}: ${why}`.slice(0, 2000),
          ...stampUpdate(actor),
        },
      });
      await reverseSource(tx, actor, "INVOICE", inv.id, `invoice ${inv.invoiceNumber} cancelled - ${why}`);
      await reverseSource(tx, actor, "INVOICE_ADJUSTMENT", inv.id, `invoice ${inv.invoiceNumber} cancelled - ${why}`);
      return inv;
    }, TX_OPTS));
    await audit(actor, "CANCEL", "Invoice", inv.id, { invoiceNumber: inv.invoiceNumber, totalAmount: inv.totalAmount, reason: why });
    revalidate();
    return { success: true, message: `Invoice ${inv.invoiceNumber} cancelled.` };
  } catch (error) {
    return { success: false, error: errorMessage(error, "Failed to cancel the invoice.") };
  }
}
