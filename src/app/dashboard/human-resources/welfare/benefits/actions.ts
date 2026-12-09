"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

export type BenefitInput = { title?: string; provider?: string; type?: string; limit?: string; status?: string };
type Result<T = undefined> = { success: true; data?: T } | { success: false; error: string; fieldErrors?: Record<string, string> };

const TYPES = ["Health", "Wellness", "Insurance", "Pension", "Other"];
const STATUSES = ["Active", "Inactive"];

function validate(input: BenefitInput) {
  const fields = {
    title: (input.title ?? "").trim(),
    provider: (input.provider ?? "").trim(),
    type: (input.type ?? "").trim(),
    limit: (input.limit ?? "").trim(),
    status: (input.status ?? "Active").trim(),
  };
  const fieldErrors: Record<string, string> = {};
  if (fields.title.length < 2) fieldErrors.title = "Enter a benefit name (at least 2 characters).";
  if (fields.title.length > 120) fieldErrors.title = "Keep the name under 120 characters.";
  if (!fields.provider) fieldErrors.provider = "Enter the provider.";
  if (!TYPES.includes(fields.type)) fieldErrors.type = "Choose a benefit type.";
  if (!fields.limit) fieldErrors.limit = "Describe the coverage or limit (e.g. KES 500,000 per year).";
  if (!STATUSES.includes(fields.status)) fieldErrors.status = "Choose Active or Inactive.";
  return { fields, fieldErrors };
}

async function duplicate(tenantId: string, title: string, exceptId?: string) {
  return prisma.benefit.findFirst({
    where: { tenantId, title: { equals: title, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
}

export async function createBenefit(input: BenefitInput): Promise<Result<{ id: string; title: string; provider: string; type: string; limit: string; status: string; createdAt: Date }>> {
  try {
    const actor = await getActor();
    const { fields, fieldErrors } = validate(input);
    if (Object.keys(fieldErrors).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors };
    if (await duplicate(actor.tenantId, fields.title)) return { success: false, error: "A benefit with this name already exists.", fieldErrors: { title: "Already exists." } };
    const row = await prisma.benefit.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "Benefit", row.id, { title: row.title, type: row.type });
    return { success: true, data: { id: row.id, title: row.title, provider: row.provider, type: row.type, limit: row.limit, status: row.status, createdAt: row.createdAt } };
  } catch (e) {
    console.error("createBenefit", e);
    return { success: false, error: "Could not save the benefit. Please try again." };
  }
}

export async function updateBenefit(id: string, input: BenefitInput): Promise<Result> {
  try {
    const actor = await getActor();
    const { fields, fieldErrors } = validate(input);
    if (Object.keys(fieldErrors).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors };
    if (await duplicate(actor.tenantId, fields.title, id)) return { success: false, error: "A benefit with this name already exists.", fieldErrors: { title: "Already exists." } };
    const n = await prisma.benefit.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (!n.count) return { success: false, error: "Benefit not found." };
    await audit(actor, "UPDATE", "Benefit", id, { title: fields.title, status: fields.status });
    return { success: true };
  } catch (e) {
    console.error("updateBenefit", e);
    return { success: false, error: "Could not update the benefit. Please try again." };
  }
}

export async function deleteBenefit(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const row = await prisma.benefit.findFirst({ where: { id, tenantId: actor.tenantId }, select: { title: true } });
    if (!row) return { success: false, error: "Benefit not found." };
    await prisma.benefit.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Benefit", id, { title: row.title });
    return { success: true };
  } catch (e) {
    console.error("deleteBenefit", e);
    return { success: false, error: "Could not delete the benefit. Please try again." };
  }
}
