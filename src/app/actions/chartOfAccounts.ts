"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { AccountType } from "@prisma/client";
import { requireTenantId } from "@/lib/tenant";

const VALID_TYPES = Object.values(AccountType) as string[];

export async function getChartOfAccounts() {
  const tenantId = await requireTenantId();
  return await prisma.chartOfAccount.findMany({
    where: { tenantId },
    orderBy: [{ accountType: "asc" }, { accountCode: "asc" }],
    include: { _count: { select: { journalLines: true } } },
  });
}

type CoaInput = { accountCode: string; accountName: string; accountType: AccountType; description?: string; isActive?: boolean };

function cleanCoa(data: CoaInput) {
  return {
    accountCode: String(data.accountCode || "").trim(),
    accountName: String(data.accountName || "").trim(),
    accountType: data.accountType,
    description: String(data.description || "").trim() || null,
  };
}

function validateCoa(c: ReturnType<typeof cleanCoa>) {
  if (!c.accountCode || !c.accountName) return "Account code and name are required.";
  if (!VALID_TYPES.includes(c.accountType)) return "Choose a valid account type.";
  return null;
}

export async function createChartOfAccount(data: CoaInput) {
  try {
    const tenantId = await requireTenantId();
    const clean = cleanCoa(data);
    const invalid = validateCoa(clean);
    if (invalid) return { success: false, error: invalid };
    const result = await prisma.chartOfAccount.create({ data: { tenantId, ...clean, isActive: true } });
    revalidatePath("/dashboard/settings/finance/chart-of-accounts");
    return { success: true, id: result.id };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "An account with that code already exists." };
    console.error("createChartOfAccount error:", error);
    return { success: false, error: "Failed to create account." };
  }
}

export async function updateChartOfAccount(id: string, data: CoaInput) {
  try {
    const tenantId = await requireTenantId();
    const clean: any = cleanCoa(data);
    const invalid = validateCoa(clean);
    if (invalid) return { success: false, error: invalid };
    if (typeof data.isActive === "boolean") clean.isActive = data.isActive;
    const res = await prisma.chartOfAccount.updateMany({ where: { id, tenantId }, data: clean });
    if (res.count === 0) return { success: false, error: "Account not found." };
    revalidatePath("/dashboard/settings/finance/chart-of-accounts");
    return { success: true };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "An account with that code already exists." };
    console.error("updateChartOfAccount error:", error);
    return { success: false, error: "Failed to update account." };
  }
}

export async function deleteChartOfAccount(id: string) {
  try {
    const tenantId = await requireTenantId();
    const account = await prisma.chartOfAccount.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { journalLines: true } } },
    });
    if (!account) return { success: false, error: "Account not found." };
    if (account._count.journalLines > 0) {
      return {
        success: false,
        error: `Cannot delete ${account.accountCode} ${account.accountName}: it has ${account._count.journalLines} journal line(s). Deactivate it instead.`,
      };
    }
    await prisma.chartOfAccount.delete({ where: { id: account.id } });
    revalidatePath("/dashboard/settings/finance/chart-of-accounts");
    return { success: true };
  } catch (error: any) {
    console.error("deleteChartOfAccount error:", error);
    return { success: false, error: "Failed to delete account." };
  }
}
