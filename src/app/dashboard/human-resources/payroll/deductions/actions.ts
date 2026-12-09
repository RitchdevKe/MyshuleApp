"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

export type DeductionInput = { name: string; type: string; amount?: number | null; percentage?: number | null };
export type Result = { success: true; id?: string } | { success: false; error: string; field?: string };

const TYPES = ["Allowance", "Deduction"];
const STATUTORY_NAMES = /^(paye|nssf|sha|shif|nhif|housing levy|ahl|affordable housing levy)$/i;

function clean(d: DeductionInput): { data?: { name: string; type: string; amount: number | null; percentage: number | null }; error?: Result } {
  const name = (d.name ?? "").trim();
  if (!name) return { error: { success: false, field: "name", error: "Name is required." } };
  if (STATUTORY_NAMES.test(name)) return { error: { success: false, field: "name", error: "Statutory deductions (PAYE, NSSF, SHA, Housing Levy) are calculated automatically; don't add them here." } };
  if (!TYPES.includes(d.type)) return { error: { success: false, field: "type", error: "Choose Allowance or Deduction." } };
  const amount = d.amount != null && Number(d.amount) !== 0 ? Number(d.amount) : null;
  const percentage = d.percentage != null && Number(d.percentage) !== 0 ? Number(d.percentage) : null;
  if (amount == null && percentage == null) return { error: { success: false, field: "amount", error: "Enter a fixed amount or a percentage of basic pay." } };
  if (amount != null && percentage != null) return { error: { success: false, field: "amount", error: "Use either a fixed amount or a percentage, not both." } };
  if (amount != null && (!Number.isFinite(amount) || amount < 0)) return { error: { success: false, field: "amount", error: "Amount must be a positive number." } };
  if (percentage != null && (!Number.isFinite(percentage) || percentage < 0 || percentage > 100)) return { error: { success: false, field: "percentage", error: "Percentage must be between 0 and 100." } };
  return { data: { name, type: d.type, amount, percentage } };
}

async function nameTaken(tenantId: string, name: string, exceptId?: string) {
  return !!(await prisma.deduction.findFirst({
    where: { tenantId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  }));
}

export async function getDeductions() {
  const { tenantId } = await getActor();
  return prisma.deduction.findMany({
    where: { tenantId },
    select: { id: true, name: true, type: true, amount: true, percentage: true },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
}

export async function createDeduction(input: DeductionInput): Promise<Result> {
  const actor = await getActor();
  const { data, error } = clean(input);
  if (error) return error;
  try {
    if (await nameTaken(actor.tenantId, data!.name)) return { success: false, field: "name", error: "A rule with this name already exists." };
    const row = await prisma.deduction.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...data! } });
    await audit(actor, "CREATE", "Deduction", row.id, { ...data! });
    return { success: true, id: row.id };
  } catch (e) {
    console.error("createDeduction", e);
    return { success: false, error: "Could not save the rule." };
  }
}

export async function updateDeduction(id: string, input: DeductionInput): Promise<Result> {
  const actor = await getActor();
  const { data, error } = clean(input);
  if (error) return error;
  try {
    if (await nameTaken(actor.tenantId, data!.name, id)) return { success: false, field: "name", error: "A rule with this name already exists." };
    const n = await prisma.deduction.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...data!, ...stampUpdate(actor) } });
    if (!n.count) return { success: false, error: "Rule not found." };
    await audit(actor, "UPDATE", "Deduction", id, { ...data! });
    return { success: true, id };
  } catch (e) {
    console.error("updateDeduction", e);
    return { success: false, error: "Could not update the rule." };
  }
}

export async function deleteDeduction(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const n = await prisma.deduction.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (!n.count) return { success: false, error: "Rule not found." };
    await audit(actor, "DELETE", "Deduction", id);
    return { success: true };
  } catch (e) {
    console.error("deleteDeduction", e);
    return { success: false, error: "Could not delete the rule." };
  }
}
