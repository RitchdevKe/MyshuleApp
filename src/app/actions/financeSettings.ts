"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

export async function getFinanceSettings() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  let settings = await prisma.financeSettings.findUnique({
    where: { tenantId: DEFAULT_TENANT_ID }
  });

  if (!settings) {
    settings = await prisma.financeSettings.create({
      data: {
        tenantId: DEFAULT_TENANT_ID
      }
    });
  }

  return settings;
}

export async function updateFinanceSettings(data: {
  invoicePrefix: string;
  receiptPrefix: string;
  allowPartialPayments: boolean;
  requireDiscountApproval: boolean;
  taxRate: number;
  defaultCurrency: string;
}) {
  try {
    const tenantId = await requireTenantId();
    const invoicePrefix = String(data.invoicePrefix || "").trim();
    const receiptPrefix = String(data.receiptPrefix || "").trim();
    const taxRate = Number(data.taxRate);
    if (!invoicePrefix || !receiptPrefix) return { success: false, error: "Invoice and receipt prefixes are required." };
    if (invoicePrefix.length > 12 || receiptPrefix.length > 12) return { success: false, error: "Prefixes must be 12 characters or fewer." };
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) return { success: false, error: "Tax rate must be between 0 and 100." };
    const clean = {
      invoicePrefix,
      receiptPrefix,
      allowPartialPayments: !!data.allowPartialPayments,
      requireDiscountApproval: !!data.requireDiscountApproval,
      taxRate,
      defaultCurrency: String(data.defaultCurrency || "KES"),
    };
    await prisma.financeSettings.upsert({ where: { tenantId }, update: clean, create: { tenantId, ...clean } });
    revalidatePath("/dashboard/settings/finance/controls");
    return { success: true };
  } catch (error: any) {
    console.error("updateFinanceSettings error:", error);
    return { success: false, error: "Failed to save financial controls." };
  }
}
