"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";

const ACCOUNT_PATHS = ["/dashboard/settings/finance/accounts", "/dashboard/settings/integrations/payment-gateways"];
const FEE_PATHS = ["/dashboard/settings/finance/fee-structures", "/dashboard/finance/fees-billing/fee-structures"];
const revalidate = (paths: string[]) => paths.forEach((p) => revalidatePath(p));
const str = (v: any) => String(v ?? "").trim();

// ---------- Bank accounts ----------

export async function getBankAccounts() {
  const tenantId = await requireTenantId();
  return await prisma.bankAccount.findMany({
    where: { tenantId },
    orderBy: { bankName: "asc" },
  });
}

type BankInput = { bankName: string; accountName: string; accountNumber: string; branchName?: string; currency?: string };

function cleanBank(data: BankInput) {
  return {
    bankName: str(data.bankName),
    accountName: str(data.accountName),
    accountNumber: str(data.accountNumber),
    branchName: str(data.branchName) || null,
    currency: str(data.currency) || "KES",
  };
}

export async function createBankAccount(data: BankInput) {
  try {
    const tenantId = await requireTenantId();
    const clean = cleanBank(data);
    if (!clean.bankName || !clean.accountName || !clean.accountNumber) {
      return { success: false, error: "Bank name, account name and account number are required." };
    }
    const dup = await prisma.bankAccount.findFirst({ where: { tenantId, accountNumber: clean.accountNumber, bankName: clean.bankName } });
    if (dup) return { success: false, error: "This bank account is already registered." };
    const result = await prisma.bankAccount.create({ data: { tenantId, ...clean, isActive: true } });
    revalidate(ACCOUNT_PATHS);
    return { success: true, id: result.id };
  } catch (error: any) {
    console.error("createBankAccount error:", error);
    return { success: false, error: "Failed to add bank account." };
  }
}

export async function updateBankAccount(id: string, data: BankInput & { isActive?: boolean }) {
  try {
    const tenantId = await requireTenantId();
    const clean: any = cleanBank(data);
    if (!clean.bankName || !clean.accountName || !clean.accountNumber) {
      return { success: false, error: "Bank name, account name and account number are required." };
    }
    if (typeof data.isActive === "boolean") clean.isActive = data.isActive;
    const res = await prisma.bankAccount.updateMany({ where: { id, tenantId }, data: clean });
    if (res.count === 0) return { success: false, error: "Bank account not found." };
    revalidate(ACCOUNT_PATHS);
    return { success: true };
  } catch (error: any) {
    console.error("updateBankAccount error:", error);
    return { success: false, error: "Failed to update bank account." };
  }
}

export async function deleteBankAccount(id: string) {
  try {
    const tenantId = await requireTenantId();
    const account = await prisma.bankAccount.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { transactions: true, reconciliations: true } } },
    });
    if (!account) return { success: false, error: "Bank account not found." };
    if (account._count.transactions || account._count.reconciliations) {
      return {
        success: false,
        error: `Cannot delete ${account.bankName}: it has ${account._count.transactions} transaction(s) and ${account._count.reconciliations} reconciliation(s). Mark it inactive instead.`,
      };
    }
    await prisma.bankAccount.delete({ where: { id: account.id } });
    revalidate(ACCOUNT_PATHS);
    return { success: true };
  } catch (error: any) {
    console.error("deleteBankAccount error:", error);
    return { success: false, error: "Failed to delete bank account." };
  }
}

// ---------- Payment gateways ----------

export async function getPaymentGateways() {
  const tenantId = await requireTenantId();
  // Never send stored API secrets to the browser.
  return await prisma.paymentGateway.findMany({
    where: { tenantId },
    select: { id: true, providerName: true, paybillNumber: true, isActive: true, apiKey: false, apiSecret: false },
    orderBy: { providerName: "asc" },
  });
}

export async function createPaymentGateway(data: { providerName: string; paybillNumber: string }) {
  try {
    const tenantId = await requireTenantId();
    const providerName = str(data.providerName);
    const paybillNumber = str(data.paybillNumber);
    if (!providerName || !paybillNumber) return { success: false, error: "Provider and paybill/account number are required." };
    const dup = await prisma.paymentGateway.findFirst({ where: { tenantId, providerName, paybillNumber } });
    if (dup) return { success: false, error: "This gateway is already configured." };
    const result = await prisma.paymentGateway.create({ data: { tenantId, providerName, paybillNumber, isActive: true } });
    revalidate(ACCOUNT_PATHS);
    return { success: true, id: result.id };
  } catch (error: any) {
    console.error("createPaymentGateway error:", error);
    return { success: false, error: "Failed to add payment gateway." };
  }
}

export async function updatePaymentGateway(id: string, data: { providerName?: string; paybillNumber?: string; isActive?: boolean }) {
  try {
    const tenantId = await requireTenantId();
    const clean: any = {};
    if (data.providerName !== undefined) clean.providerName = str(data.providerName);
    if (data.paybillNumber !== undefined) clean.paybillNumber = str(data.paybillNumber);
    if (typeof data.isActive === "boolean") clean.isActive = data.isActive;
    if (clean.providerName === "" || clean.paybillNumber === "") return { success: false, error: "Provider and paybill/account number are required." };
    const res = await prisma.paymentGateway.updateMany({ where: { id, tenantId }, data: clean });
    if (res.count === 0) return { success: false, error: "Payment gateway not found." };
    revalidate(ACCOUNT_PATHS);
    return { success: true };
  } catch (error: any) {
    console.error("updatePaymentGateway error:", error);
    return { success: false, error: "Failed to update payment gateway." };
  }
}

export async function deletePaymentGateway(id: string) {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.paymentGateway.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Payment gateway not found." };
    revalidate(ACCOUNT_PATHS);
    return { success: true };
  } catch (error: any) {
    console.error("deletePaymentGateway error:", error);
    return { success: false, error: "Failed to delete payment gateway." };
  }
}

// ---------- Fee structures ----------

export async function getFeeStructures() {
  const tenantId = await requireTenantId();
  return await prisma.feeStructure.findMany({
    where: { tenantId },
    include: { academicYear: true, class: true, items: true },
    orderBy: [{ academicYear: { name: "desc" } }, { class: { name: "asc" } }],
  });
}

type FeeInput = { academicYearId: string; classId: string; name: string; items: { name: string; amount: number }[] };

async function validateFee(tenantId: string, data: FeeInput) {
  const name = str(data.name);
  if (!name) return { error: "Structure name is required." };
  const items = (data.items || []).map((i) => ({ name: str(i.name), amount: Number(i.amount) }));
  if (items.length === 0) return { error: "Add at least one fee item." };
  if (items.some((i) => !i.name)) return { error: "Every fee item needs a name." };
  if (items.some((i) => !Number.isFinite(i.amount) || i.amount < 0)) return { error: "Fee amounts must be zero or more." };
  const [year, cls] = await Promise.all([
    prisma.academicYear.findFirst({ where: { id: data.academicYearId, tenantId } }),
    prisma.class.findFirst({ where: { id: data.classId, tenantId } }),
  ]);
  if (!year) return { error: "Select a valid academic year." };
  if (!cls) return { error: "Select a valid class." };
  return { name, items, totalAmount: items.reduce((s, i) => s + i.amount, 0) };
}

export async function createFeeStructure(data: FeeInput) {
  try {
    const tenantId = await requireTenantId();
    const v = await validateFee(tenantId, data);
    if ("error" in v) return { success: false, error: v.error };
    const result = await prisma.feeStructure.create({
      data: {
        tenantId,
        academicYearId: data.academicYearId,
        classId: data.classId,
        name: v.name!,
        totalAmount: v.totalAmount!,
        items: { create: v.items! },
      },
    });
    revalidate(FEE_PATHS);
    return { success: true, id: result.id };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "A fee structure with this name already exists for that class and year." };
    console.error("createFeeStructure error:", error);
    return { success: false, error: "Failed to create fee structure." };
  }
}

export async function updateFeeStructure(id: string, data: FeeInput) {
  try {
    const tenantId = await requireTenantId();
    const existing = await prisma.feeStructure.findFirst({ where: { id, tenantId } });
    if (!existing) return { success: false, error: "Fee structure not found." };
    const v = await validateFee(tenantId, data);
    if ("error" in v) return { success: false, error: v.error };
    await prisma.$transaction([
      prisma.feeItem.deleteMany({ where: { feeStructureId: existing.id } }),
      prisma.feeStructure.update({
        where: { id: existing.id },
        data: {
          academicYearId: data.academicYearId,
          classId: data.classId,
          name: v.name!,
          totalAmount: v.totalAmount!,
          items: { create: v.items! },
        },
      }),
    ]);
    revalidate(FEE_PATHS);
    return { success: true };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "A fee structure with this name already exists for that class and year." };
    console.error("updateFeeStructure error:", error);
    return { success: false, error: "Failed to update fee structure." };
  }
}

export async function deleteFeeStructure(id: string) {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.feeStructure.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Fee structure not found." };
    revalidate(FEE_PATHS);
    return { success: true };
  } catch (error: any) {
    console.error("deleteFeeStructure error:", error);
    return { success: false, error: "Failed to delete fee structure." };
  }
}

export async function recordPayment(data: {
  invoiceId: string;
  amount: number;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "CREDIT_CARD" | "CHEQUE";
  referenceNumber?: string;
  notes?: string;
}) {
  try {
    const tenantId = await requireTenantId();
    const amount = Math.round(Number(data.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) return { success: false, error: "Enter an amount greater than zero." };
    if (!["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CREDIT_CARD", "CHEQUE"].includes(data.paymentMethod)) {
      return { success: false, error: "Select a payment method." };
    }
    const session = await getSession();
    if (!session?.userId) return { success: false, error: "Sign in again to record payments." };

    const result = await prisma.$transaction(async tx => {
      const invoice = await tx.invoice.findFirst({ where: { id: data.invoiceId, tenantId } });
      if (!invoice) return { error: "Invoice not found." };
      if (invoice.status === "CANCELLED" || invoice.status === "DRAFT") return { error: "This invoice isn't open for payments." };
      if (amount > invoice.balanceDue + 0.005) return { error: `That's more than the balance due (KES ${invoice.balanceDue.toLocaleString("en-KE")}).` };

      const amountPaid = Math.round((invoice.amountPaid + amount) * 100) / 100;
      const balanceDue = Math.max(0, Math.round((invoice.totalAmount - amountPaid) * 100) / 100);
      const payment = await tx.payment.create({
        data: {
          tenantId,
          invoiceId: invoice.id,
          studentId: invoice.studentId,
          amount,
          paymentMethod: data.paymentMethod,
          referenceNumber: str(data.referenceNumber) || null,
          notes: str(data.notes) || null,
          recordedById: session.userId,
          receiptNumber: `REC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        },
      });
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { amountPaid, balanceDue, status: balanceDue <= 0 ? "PAID" : "PARTIALLY_PAID" },
      });
      return { payment, amountPaid, balanceDue };
    }, { maxWait: 15000, timeout: 30000 });

    if ("error" in result) return { success: false, error: result.error };
    revalidatePath("/dashboard/registration/parents/finance");
    return {
      success: true,
      paymentId: result.payment.id,
      receiptNumber: result.payment.receiptNumber,
      amountPaid: result.amountPaid,
      balanceDue: result.balanceDue,
    };
  } catch (error) {
    console.error("recordPayment error:", error);
    return { success: false, error: "Failed to record the payment." };
  }
}
