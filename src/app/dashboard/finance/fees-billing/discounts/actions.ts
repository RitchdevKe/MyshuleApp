"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { audit, getActor, stampUpdate, userNames } from "@/lib/ownership";
import { BillingError, errorMessage, FEES_PATHS, invoiceStatusFor, postInvoiceAdjustment, round2, TX_OPTS, withRetry } from "../_shared/billing";

export async function getDiscountedInvoices() {
  const tenantId = await requireTenantId();
  const rows = await prisma.invoice.findMany({
    where: { tenantId, discount: { gt: 0 }, status: { not: "CANCELLED" } },
    select: {
      id: true, invoiceNumber: true, subTotal: true, discount: true, totalAmount: true, balanceDue: true, status: true, updatedById: true,
      student: { select: { firstName: true, lastName: true, admissionNumber: true } },
    },
    orderBy: { issueDate: "desc" },
  });
  const names = await userNames(tenantId, rows.map((r) => r.updatedById));
  return rows.map((r) => ({ ...r, changedBy: r.updatedById ? names.get(r.updatedById) ?? null : null }));
}

/**
 * Sets the invoice's discount (scholarship / waiver / sibling discount). The new value replaces the old one;
 * 0 removes it. The difference is posted as an INVOICE_ADJUSTMENT journal (Dr Fee Discounts / Cr Fees Receivable).
 */
export async function applyDiscount(data: { invoiceId: string; mode: "AMOUNT" | "PERCENT"; value: number; reason: string }) {
  try {
    const actor = await getActor();
    const value = Number(data.value);
    const reason = String(data.reason ?? "").trim();
    if (!data.invoiceId) throw new BillingError("Select an invoice.");
    if (!Number.isFinite(value) || value < 0) throw new BillingError("Enter a discount of zero or more.");
    if (data.mode === "PERCENT" && value > 100) throw new BillingError("A percentage discount cannot be more than 100%.");
    if (!reason) throw new BillingError("Enter a reason (e.g. scholarship, sibling discount, waiver).");

    const r = await withRetry(() => prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findFirst({ where: { id: data.invoiceId, tenantId: actor.tenantId } });
      if (!inv) throw new BillingError("Invoice not found.");
      if (inv.status === "CANCELLED") throw new BillingError(`Invoice ${inv.invoiceNumber} is cancelled.`);
      const discount = round2(data.mode === "PERCENT" ? (inv.subTotal * value) / 100 : value);
      if (discount > inv.subTotal) throw new BillingError(`The discount cannot be more than the invoice charges (KSh ${inv.subTotal.toLocaleString()}).`);
      if (discount === round2(inv.discount)) throw new BillingError(`Invoice ${inv.invoiceNumber} already has a discount of KSh ${discount.toLocaleString()}.`);
      const totalAmount = round2(inv.subTotal - discount);
      if (totalAmount < inv.amountPaid)
        throw new BillingError(`The invoice total would fall below what has been paid (KSh ${inv.amountPaid.toLocaleString()}). Refund the payment first.`);
      const balanceDue = round2(totalAmount - inv.amountPaid);
      const status = invoiceStatusFor(totalAmount, inv.amountPaid);
      await tx.invoice.updateMany({
        where: { id: inv.id, tenantId: actor.tenantId },
        data: {
          discount,
          totalAmount,
          balanceDue,
          status,
          notes: `${inv.notes ? `${inv.notes}\n` : ""}Discount set to KSh ${discount} by ${actor.name}: ${reason}`.slice(0, 2000),
          ...stampUpdate(actor),
        },
      });
      const posted = await postInvoiceAdjustment(tx, actor, inv, { discountDelta: discount - inv.discount, description: `discount ${inv.discount} -> ${discount} - ${reason}` });
      return { inv, discount, totalAmount, balanceDue, status, posted };
    }, TX_OPTS));

    await audit(actor, "UPDATE", "Invoice", r.inv.id, { invoiceNumber: r.inv.invoiceNumber, discountFrom: r.inv.discount, discountTo: r.discount, reason, ledger: r.posted ? "posted" : "invoice not yet in ledger" });
    FEES_PATHS.forEach((p) => revalidatePath(p));
    return {
      success: true,
      message: `${r.inv.invoiceNumber}: discount ${r.discount > 0 ? `set to KSh ${r.discount.toLocaleString()}` : "removed"}. New balance KSh ${r.balanceDue.toLocaleString()}.${
        r.posted ? "" : " (Invoice not in the ledger yet; it will be posted at its discounted amount by Post unposted documents.)"
      }`,
    };
  } catch (error) {
    return { success: false, error: errorMessage(error, "Failed to apply the discount.") };
  }
}
