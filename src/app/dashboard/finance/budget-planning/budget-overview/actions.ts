"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { financialYearFor, LedgerError } from "@/lib/ledger";

type Result = { success: true; message: string } | { success: false; error: string; fieldErrors?: Record<string, string> };
const PATH = "/dashboard/finance/budget-planning";
const EDITABLE = ["DRAFT", "REJECTED"];

/** fy: an existing FinancialYear id, or "year:2027" to use/create the financial year covering that calendar year. */
export async function createBudget(d: { name: string; fy: string; totalAmount: number }): Promise<Result> {
  const actor = await getActor();
  const fe: Record<string, string> = {};
  const name = d.name?.trim();
  if (!name) fe.name = "Budget name is required.";
  if (!d.fy) fe.fy = "Choose a financial year.";
  if (!(d.totalAmount > 0)) fe.totalAmount = "Total must be greater than 0.";
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };
  try {
    let fyId: string;
    if (d.fy.startsWith("year:")) {
      const y = parseInt(d.fy.slice(5), 10);
      if (!(y >= 2000 && y <= 2100)) return { success: false, error: "Invalid year.", fieldErrors: { fy: "Invalid year." } };
      fyId = (await financialYearFor(prisma, actor, new Date(y, 6, 1))).id;
    } else {
      const fy = await prisma.financialYear.findFirst({ where: { id: d.fy, tenantId: actor.tenantId } });
      if (!fy) return { success: false, error: "Financial year not found.", fieldErrors: { fy: "Not found." } };
      if (fy.isClosed) return { success: false, error: `${fy.name} is closed.`, fieldErrors: { fy: "This year is closed." } };
      fyId = fy.id;
    }
    if (await prisma.budget.count({ where: { tenantId: actor.tenantId, financialYearId: fyId, name: { equals: name, mode: "insensitive" } } }))
      return { success: false, error: "A budget with this name already exists for that year.", fieldErrors: { name: "Name already used this year." } };
    const b = await prisma.budget.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), financialYearId: fyId, name: name!, totalAmount: d.totalAmount, status: "DRAFT" } });
    await audit(actor, "CREATE", "Budget", b.id, { name: b.name, totalAmount: b.totalAmount, financialYearId: fyId });
    revalidatePath(PATH, "layout");
    return { success: true, message: `Budget "${b.name}" created as a draft.` };
  } catch (e) {
    if (e instanceof LedgerError) return { success: false, error: e.message };
    console.error("createBudget", e);
    return { success: false, error: "Failed to create budget." };
  }
}

export async function updateBudget(id: string, d: { name: string; totalAmount: number }): Promise<Result> {
  const actor = await getActor();
  const b = await prisma.budget.findFirst({ where: { id, tenantId: actor.tenantId }, include: { departments: true } });
  if (!b) return { success: false, error: "Budget not found." };
  if (!EDITABLE.includes(b.status)) return { success: false, error: `A budget that is ${b.status.replace("_", " ").toLowerCase()} cannot be edited.` };
  const name = d.name?.trim();
  const fe: Record<string, string> = {};
  if (!name) fe.name = "Budget name is required.";
  if (!(d.totalAmount > 0)) fe.totalAmount = "Total must be greater than 0.";
  const allocated = b.departments.reduce((s, x) => s + x.allocatedAmount, 0);
  if (!fe.totalAmount && d.totalAmount < allocated) fe.totalAmount = `Departments already have KSh ${allocated.toLocaleString()} allocated.`;
  if (name && (await prisma.budget.count({ where: { tenantId: actor.tenantId, financialYearId: b.financialYearId, id: { not: id }, name: { equals: name, mode: "insensitive" } } }))) fe.name = "Name already used this year.";
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };
  await prisma.budget.updateMany({ where: { id, tenantId: actor.tenantId }, data: { name: name!, totalAmount: d.totalAmount, status: "DRAFT", ...stampUpdate(actor) } });
  await audit(actor, "UPDATE", "Budget", id, { name, totalAmount: d.totalAmount, previousStatus: b.status });
  revalidatePath(PATH, "layout");
  return { success: true, message: b.status === "REJECTED" ? "Budget updated and returned to draft. Submit it again when ready." : "Budget updated." };
}

export async function deleteBudget(id: string): Promise<Result> {
  const actor = await getActor();
  const b = await prisma.budget.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!b) return { success: false, error: "Budget not found." };
  if (!EDITABLE.includes(b.status)) return { success: false, error: "Only draft or rejected budgets can be deleted." };
  await prisma.$transaction([
    prisma.budgetApproval.deleteMany({ where: { tenantId: actor.tenantId, budgetId: id } }),
    prisma.budget.deleteMany({ where: { id, tenantId: actor.tenantId } }),
  ]);
  await audit(actor, "DELETE", "Budget", id, { name: b.name, totalAmount: b.totalAmount });
  revalidatePath(PATH, "layout");
  return { success: true, message: `Budget "${b.name}" deleted.` };
}

/** Sends a draft (or rejected and revised) budget for approval. */
export async function submitBudget(id: string, note?: string): Promise<Result> {
  const actor = await getActor();
  const b = await prisma.budget.findFirst({ where: { id, tenantId: actor.tenantId }, include: { departments: true } });
  if (!b) return { success: false, error: "Budget not found." };
  if (!EDITABLE.includes(b.status)) return { success: false, error: "This budget has already been submitted." };
  if (!b.departments.length) return { success: false, error: "Allocate the budget to at least one department before submitting." };
  const [, approval] = await prisma.$transaction([
    prisma.budget.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "PENDING_APPROVAL", ...stampUpdate(actor) } }),
    prisma.budgetApproval.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), budgetId: id, requestedBy: actor.name, status: "PENDING", notes: note?.trim() || null } }),
  ]);
  await audit(actor, "SUBMIT", "Budget", id, { approvalId: approval.id, totalAmount: b.totalAmount });
  revalidatePath(PATH, "layout");
  return { success: true, message: `"${b.name}" submitted for approval.` };
}
