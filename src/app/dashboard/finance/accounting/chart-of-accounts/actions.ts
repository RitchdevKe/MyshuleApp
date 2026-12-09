"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { AccountType } from "@prisma/client";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { ensureLedgerSetup } from "@/lib/ledger";

const TYPES = Object.values(AccountType) as string[];
type Input = { accountCode: string; accountName: string; accountType: AccountType; description?: string };
type Result = { success: true; id?: string } | { success: false; error: string; field?: string };

function clean(d: Input) {
  return {
    accountCode: String(d.accountCode ?? "").trim(),
    accountName: String(d.accountName ?? "").trim(),
    accountType: d.accountType,
    description: String(d.description ?? "").trim() || null,
  };
}

function validate(c: ReturnType<typeof clean>): Result | null {
  if (!c.accountCode) return { success: false, field: "accountCode", error: "Account code is required." };
  if (!/^[A-Za-z0-9.\-]{1,20}$/.test(c.accountCode)) return { success: false, field: "accountCode", error: "Use up to 20 letters, digits, dots or dashes for the code." };
  if (!c.accountName) return { success: false, field: "accountName", error: "Account name is required." };
  if (c.accountName.length > 120) return { success: false, field: "accountName", error: "Account name is too long (max 120)." };
  if (!TYPES.includes(c.accountType)) return { success: false, field: "accountType", error: "Choose a valid account type." };
  return null;
}

function refresh() {
  revalidatePath("/dashboard/finance/accounting/chart-of-accounts");
  revalidatePath("/dashboard/settings/finance/chart-of-accounts");
}

export async function addChartOfAccount(data: Input): Promise<Result> {
  try {
    const actor = await getActor();
    const c = clean(data);
    const bad = validate(c);
    if (bad) return bad;
    const row = await prisma.chartOfAccount.create({ data: { tenantId: actor.tenantId, ...c, isActive: true, ...stampCreate(actor) } });
    await audit(actor, "CREATE", "ChartOfAccount", row.id, { code: c.accountCode, name: c.accountName, type: c.accountType });
    refresh();
    return { success: true, id: row.id };
  } catch (e: any) {
    if (e?.code === "P2002") return { success: false, field: "accountCode", error: "An account with that code already exists." };
    console.error("addChartOfAccount", e);
    return { success: false, error: "Could not save the account." };
  }
}

export async function updateChartOfAccount(id: string, data: Input): Promise<Result> {
  try {
    const actor = await getActor();
    const c = clean(data);
    const bad = validate(c);
    if (bad) return bad;
    const acc = await prisma.chartOfAccount.findFirst({ where: { id, tenantId: actor.tenantId }, include: { _count: { select: { journalLines: true } } } });
    if (!acc) return { success: false, error: "Account not found." };
    if (acc.accountType !== c.accountType) {
      if (acc.systemKey) return { success: false, field: "accountType", error: "This is a system account used by automatic postings; its type cannot change." };
      if (acc._count.journalLines > 0) return { success: false, field: "accountType", error: `This account has ${acc._count.journalLines} journal line(s); its type cannot change.` };
    }
    await prisma.chartOfAccount.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...c, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "ChartOfAccount", id, { code: c.accountCode, name: c.accountName, type: c.accountType });
    refresh();
    return { success: true, id };
  } catch (e: any) {
    if (e?.code === "P2002") return { success: false, field: "accountCode", error: "An account with that code already exists." };
    console.error("updateChartOfAccount", e);
    return { success: false, error: "Could not update the account." };
  }
}

export async function setChartOfAccountActive(id: string, isActive: boolean): Promise<Result> {
  try {
    const actor = await getActor();
    const acc = await prisma.chartOfAccount.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!acc) return { success: false, error: "Account not found." };
    if (acc.systemKey && !isActive) return { success: false, error: "System accounts are used by automatic postings and cannot be deactivated." };
    await prisma.chartOfAccount.updateMany({ where: { id, tenantId: actor.tenantId }, data: { isActive, ...stampUpdate(actor) } });
    await audit(actor, isActive ? "RESTORE" : "ARCHIVE", "ChartOfAccount", id, { code: acc.accountCode });
    refresh();
    return { success: true, id };
  } catch (e) {
    console.error("setChartOfAccountActive", e);
    return { success: false, error: "Could not change the account status." };
  }
}

export async function deleteChartOfAccount(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const acc = await prisma.chartOfAccount.findFirst({ where: { id, tenantId: actor.tenantId }, include: { _count: { select: { journalLines: true } } } });
    if (!acc) return { success: false, error: "Account not found." };
    if (acc.systemKey) return { success: false, error: `${acc.accountCode} ${acc.accountName} is a system account used by automatic postings and cannot be deleted.` };
    if (acc._count.journalLines > 0) return { success: false, error: `Cannot delete ${acc.accountCode} ${acc.accountName}: it has ${acc._count.journalLines} journal line(s). Deactivate it instead.` };
    const linkedBank = await prisma.bankAccount.count({ where: { tenantId: actor.tenantId, chartOfAccountId: id } });
    if (linkedBank) return { success: false, error: "A bank account posts to this ledger account. Unlink it first." };
    await prisma.chartOfAccount.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "ChartOfAccount", id, { code: acc.accountCode, name: acc.accountName });
    refresh();
    return { success: true };
  } catch (e) {
    console.error("deleteChartOfAccount", e);
    return { success: false, error: "Could not delete the account." };
  }
}

/** Creates any missing default system accounts (Cash, Bank, Fees Receivable, Fee Income, ...). */
export async function setupDefaultAccounts(): Promise<Result> {
  try {
    const actor = await getActor();
    const before = await prisma.chartOfAccount.count({ where: { tenantId: actor.tenantId } });
    await ensureLedgerSetup(prisma, actor);
    const after = await prisma.chartOfAccount.count({ where: { tenantId: actor.tenantId } });
    await audit(actor, "CREATE", "ChartOfAccount", null, { setupDefaults: true, created: after - before });
    refresh();
    return { success: true };
  } catch (e) {
    console.error("setupDefaultAccounts", e);
    return { success: false, error: "Could not create the default accounts." };
  }
}
