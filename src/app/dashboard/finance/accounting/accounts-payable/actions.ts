"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import type { PaymentMethod } from "@prisma/client";
import { getActor, audit } from "@/lib/ownership";
import { postJournal, reverseSource, cashAccountFor, ensureLedgerSetup, LedgerError } from "@/lib/ledger";

type Result = { success: true; id?: string } | { success: false; error: string; field?: string };
const TX = { maxWait: 15000, timeout: 30000 };
const PATH = "/dashboard/finance/accounting/accounts-payable";
const METHODS: PaymentMethod[] = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as PaymentMethod[];

function parseDate(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? "")) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

/** Records a supplier bill: Dr expense (chosen account) / Cr Accounts Payable, in one transaction with the bill. */
export async function createBill(data: { vendorName: string; ref: string; amount: number; billDate: string; dueDate: string; expenseAccountId: string; description?: string }): Promise<Result> {
  try {
    const actor = await getActor();
    const vendorName = String(data.vendorName ?? "").trim();
    const ref = String(data.ref ?? "").trim();
    const amount = Math.round(Number(data.amount) * 100) / 100;
    const billDate = parseDate(data.billDate);
    const dueDate = parseDate(data.dueDate);
    if (!vendorName) return { success: false, field: "vendorName", error: "Supplier name is required." };
    if (!ref) return { success: false, field: "ref", error: "Bill reference is required." };
    if (!(amount > 0)) return { success: false, field: "amount", error: "Amount must be greater than zero." };
    if (!billDate) return { success: false, field: "billDate", error: "Bill date is required." };
    if (!dueDate) return { success: false, field: "dueDate", error: "Due date is required." };
    if (dueDate < billDate) return { success: false, field: "dueDate", error: "Due date cannot be before the bill date." };
    const expenseId = data.expenseAccountId || (await ensureLedgerSetup(prisma, actor)).get("GENERAL_EXPENSES");
    const account = await prisma.chartOfAccount.findFirst({ where: { id: expenseId, tenantId: actor.tenantId, isActive: true, accountType: { in: ["EXPENSE", "ASSET"] } } });
    if (!account) return { success: false, field: "expenseAccountId", error: "Choose the expense (or asset) account to charge." };
    const dup = await prisma.purchaseOrder.findFirst({ where: { poNumber: ref } });
    if (dup) return { success: false, field: "ref", error: "That bill reference is already used. Use the supplier's invoice number with a prefix if needed." };

    const bill = await prisma.$transaction(async (tx) => {
      let supplier = await tx.supplier.findFirst({ where: { tenantId: actor.tenantId, name: { equals: vendorName, mode: "insensitive" } } });
      if (!supplier) supplier = await tx.supplier.create({ data: { tenantId: actor.tenantId, name: vendorName } });
      const pr = await tx.purchaseRequest.create({
        data: { tenantId: actor.tenantId, requestNumber: `BILL-${ref}`.slice(0, 60), requestedBy: actor.name, department: actor.department ?? undefined, description: data.description?.trim() || `Supplier bill ${ref}`, amount, status: "APPROVED", supplierId: supplier.id },
      });
      const po = await tx.purchaseOrder.create({
        data: { tenantId: actor.tenantId, poNumber: ref, requestId: pr.id, supplierId: supplier.id, totalAmount: amount, status: "OPEN", issueDate: billDate, deliveryDate: dueDate },
      });
      await postJournal(tx, actor, {
        date: billDate,
        description: `Supplier bill ${ref} - ${supplier.name}`,
        sourceType: "SUPPLIER_BILL",
        sourceId: po.id,
        lines: [{ accountId: account.id, debit: amount }, { systemKey: "ACCOUNTS_PAYABLE", credit: amount }],
      });
      return po;
    }, TX);
    await audit(actor, "CREATE", "PurchaseOrder", bill.id, { kind: "SUPPLIER_BILL", ref, amount, supplier: vendorName });
    revalidatePath(PATH);
    return { success: true, id: bill.id };
  } catch (e: any) {
    if (e instanceof LedgerError) return { success: false, error: e.message };
    if (e?.code === "P2002") return { success: false, field: "ref", error: "That bill reference is already used." };
    console.error("createBill", e);
    return { success: false, error: "Could not record the bill." };
  }
}

/** Pays an open bill in full: Dr Accounts Payable / Cr Cash, Bank or Mobile Money. */
export async function payBill(id: string, data: { paymentDate: string; method: PaymentMethod }): Promise<Result> {
  try {
    const actor = await getActor();
    const date = parseDate(data.paymentDate);
    if (!date) return { success: false, field: "paymentDate", error: "Payment date is required." };
    if (!METHODS.includes(data.method)) return { success: false, field: "method", error: "Choose how the bill was paid." };
    const bill = await prisma.purchaseOrder.findFirst({ where: { id, tenantId: actor.tenantId }, include: { supplier: true } });
    if (!bill) return { success: false, error: "Bill not found." };
    if (bill.status === "PAID") return { success: false, error: "This bill is already paid." };
    if (bill.status !== "OPEN" && bill.status !== "OVERDUE") return { success: false, error: "Only open bills can be paid here." };
    await prisma.$transaction(async (tx) => {
      const n = await tx.purchaseOrder.updateMany({ where: { id, tenantId: actor.tenantId, status: { in: ["OPEN", "OVERDUE"] } }, data: { status: "PAID" } });
      if (!n.count) throw new LedgerError("This bill was changed by someone else. Refresh and try again.");
      await postJournal(tx, actor, {
        date,
        description: `Payment of bill ${bill.poNumber} - ${bill.supplier.name}`,
        sourceType: "BILL_PAYMENT",
        sourceId: bill.id,
        lines: [{ systemKey: "ACCOUNTS_PAYABLE", debit: bill.totalAmount }, { systemKey: cashAccountFor(data.method), credit: bill.totalAmount }],
      });
    }, TX);
    await audit(actor, "PAY", "PurchaseOrder", id, { ref: bill.poNumber, amount: bill.totalAmount, method: data.method });
    revalidatePath(PATH);
    return { success: true, id };
  } catch (e) {
    if (e instanceof LedgerError) return { success: false, error: e.message };
    console.error("payBill", e);
    return { success: false, error: "Could not record the payment." };
  }
}

/** Cancels an unpaid bill and reverses its posting. */
export async function cancelBill(id: string, reason: string): Promise<Result> {
  try {
    const actor = await getActor();
    const why = String(reason ?? "").trim();
    if (!why) return { success: false, error: "Give a reason for cancelling." };
    const bill = await prisma.purchaseOrder.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!bill) return { success: false, error: "Bill not found." };
    if (bill.status === "PAID") return { success: false, error: "A paid bill cannot be cancelled." };
    if (bill.status !== "OPEN" && bill.status !== "OVERDUE") return { success: false, error: "Only open bills can be cancelled." };
    await prisma.$transaction(async (tx) => {
      await tx.purchaseOrder.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "CANCELLED" } });
      await reverseSource(tx, actor, "SUPPLIER_BILL", id, `Bill ${bill.poNumber} cancelled: ${why}`);
    }, TX);
    await audit(actor, "CANCEL", "PurchaseOrder", id, { ref: bill.poNumber, reason: why });
    revalidatePath(PATH);
    return { success: true, id };
  } catch (e) {
    if (e instanceof LedgerError) return { success: false, error: e.message };
    console.error("cancelBill", e);
    return { success: false, error: "Could not cancel the bill." };
  }
}
