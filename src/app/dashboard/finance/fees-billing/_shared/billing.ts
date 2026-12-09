import type { InvoiceStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { Actor } from "@/lib/ownership";
import { isPosted, LedgerError, postJournal, type PostLine } from "@/lib/ledger";

/**
 * Server-only helpers shared by the Fees & Billing actions (not a "use server" file).
 */
type Db = Prisma.TransactionClient | typeof prisma;

export const TX_OPTS = { maxWait: 15000, timeout: 30000 };
export const FEES_PATHS = [
  "/dashboard/finance/fees-billing",
  "/dashboard/finance/fees-billing/student-accounts",
  "/dashboard/finance/fees-billing/billing-runs",
  "/dashboard/finance/fees-billing/adjustments",
  "/dashboard/finance/fees-billing/discounts",
  "/dashboard/finance/fees-billing/statements",
];

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Status that follows from the amounts. Cancelled invoices stay cancelled. */
export function invoiceStatusFor(totalAmount: number, amountPaid: number): InvoiceStatus {
  const balance = round2(totalAmount - amountPaid);
  if (balance <= 0) return "PAID";
  if (amountPaid > 0) return "PARTIALLY_PAID";
  return "UNPAID";
}

/** Next invoice number for the school, e.g. INV-2026-000042 (unique per school). */
export async function nextInvoiceNumber(db: Db, tenantId: string, date: Date) {
  const prefix = `INV-${date.getFullYear()}-`;
  const last = await db.invoice.findFirst({
    where: { tenantId, invoiceNumber: { startsWith: prefix } },
    orderBy: { invoiceNumber: "desc" },
    select: { invoiceNumber: true },
  });
  const n = last ? parseInt(last.invoiceNumber.slice(prefix.length), 10) || 0 : 0;
  return `${prefix}${String(n + 1).padStart(6, "0")}`;
}

/**
 * Posts the ledger effect of changing an invoice after it was issued (discount, extra charge, credit note).
 * One journal per change, sourceType "INVOICE_ADJUSTMENT", sourceId = invoice id:
 *   income +x  -> Dr Fees Receivable x / Cr Fee Income x      (and the mirror for -x)
 *   discount +d -> Dr Fee Discounts d  / Cr Fees Receivable d  (and the mirror for -d)
 * Only posts when the invoice itself is already in the ledger; an unposted (legacy) invoice is left for the
 * "Post unposted documents" action, which posts it at its current (adjusted) amounts. Returns true if posted.
 */
export async function postInvoiceAdjustment(
  db: Db,
  actor: Actor,
  inv: { id: string; invoiceNumber: string },
  change: { incomeDelta?: number; discountDelta?: number; description: string; date?: Date },
) {
  if (!(await isPosted(db, actor.tenantId, "INVOICE", inv.id))) return false;
  const income = round2(change.incomeDelta || 0);
  const discount = round2(change.discountDelta || 0);
  const receivable = round2(income - discount);
  const lines: PostLine[] = [];
  if (income > 0) lines.push({ systemKey: "FEE_INCOME", credit: income });
  if (income < 0) lines.push({ systemKey: "FEE_INCOME", debit: -income });
  if (discount > 0) lines.push({ systemKey: "FEE_DISCOUNTS", debit: discount });
  if (discount < 0) lines.push({ systemKey: "FEE_DISCOUNTS", credit: -discount });
  if (receivable > 0) lines.push({ systemKey: "FEES_RECEIVABLE", debit: receivable });
  if (receivable < 0) lines.push({ systemKey: "FEES_RECEIVABLE", credit: -receivable });
  if (!lines.length) return false;
  await postJournal(db, actor, {
    date: change.date ?? new Date(),
    description: `Invoice ${inv.invoiceNumber}: ${change.description}`,
    sourceType: "INVOICE_ADJUSTMENT",
    sourceId: inv.id,
    lines,
  });
  return true;
}

/** User-facing message for an error thrown inside a billing action. */
export function errorMessage(error: unknown, fallback: string) {
  if (error instanceof LedgerError) return `Ledger: ${error.message}`;
  if (error instanceof BillingError) return error.message;
  const code = (error as { code?: string })?.code;
  if (code === "P2002") return "That number is already in use. Please try again.";
  if (code) console.error(fallback, code, (error as Error)?.message?.slice(-300));
  if (code === "P2024") return "The database is busy right now. Please try again in a moment.";
  if (code === "P2028") return "The database took too long to respond. Please try again.";
  console.error(fallback, error);
  return fallback;
}

/** A validation problem to show to the user as-is. */
export class BillingError extends Error {}

/**
 * Runs a write transaction, retrying up to twice when a unique number (journal entry number, invoice number)
 * was taken by a parallel posting. BillingError/LedgerError are never retried.
 */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if ((err as { code?: string })?.code === "P2002" && attempt < 2) continue;
      throw err;
    }
  }
}
