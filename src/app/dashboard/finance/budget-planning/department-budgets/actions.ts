"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const DEPARTMENTS = ["ACADEMICS", "ADMINISTRATION", "TRANSPORT", "KITCHEN", "SUPPORT"];
const EDITABLE = ["DRAFT", "REJECTED"];

/** Sets (creates or replaces) a department's allocation. Allocations cannot exceed the budget total. */
export async function setAllocation(d: { budgetId: string; departmentName: string; amount: number }) {
  const actor = await getActor();
  const fe: Record<string, string> = {};
  if (!d.budgetId) fe.budgetId = "Choose a budget.";
  if (!DEPARTMENTS.includes(d.departmentName)) fe.departmentName = "Choose a department.";
  if (!(d.amount > 0)) fe.amount = "Amount must be greater than 0.";
  if (Object.keys(fe).length) return { success: false as const, error: "Please fix the highlighted fields.", fieldErrors: fe };
  const b = await prisma.budget.findFirst({ where: { id: d.budgetId, tenantId: actor.tenantId }, include: { departments: true } });
  if (!b) return { success: false as const, error: "Budget not found." };
  if (!EDITABLE.includes(b.status)) return { success: false as const, error: "Allocations can only change while the budget is a draft or rejected." };
  const existing = b.departments.find((x) => x.departmentName === d.departmentName);
  const others = b.departments.filter((x) => x !== existing).reduce((s, x) => s + x.allocatedAmount, 0);
  if (others + d.amount > b.totalAmount + 0.001)
    return { success: false as const, error: `That would allocate KSh ${(others + d.amount).toLocaleString()} of a KSh ${b.totalAmount.toLocaleString()} budget.`, fieldErrors: { amount: `At most KSh ${(b.totalAmount - others).toLocaleString()} is left to allocate.` } };
  let id: string;
  if (existing) {
    await prisma.departmentBudget.updateMany({ where: { id: existing.id, budgetId: b.id }, data: { allocatedAmount: d.amount, ...stampUpdate(actor) } });
    id = existing.id;
  } else {
    id = (await prisma.departmentBudget.create({ data: { budgetId: b.id, ...stampCreate(actor), departmentName: d.departmentName, allocatedAmount: d.amount, spentAmount: 0 } })).id;
  }
  if (b.status === "REJECTED") await prisma.budget.updateMany({ where: { id: b.id, tenantId: actor.tenantId }, data: { status: "DRAFT", ...stampUpdate(actor) } });
  await audit(actor, existing ? "UPDATE" : "CREATE", "DepartmentBudget", id, { budgetId: b.id, department: d.departmentName, amount: d.amount });
  revalidatePath("/dashboard/finance/budget-planning", "layout");
  return { success: true as const, message: `${d.departmentName.charAt(0)}${d.departmentName.slice(1).toLowerCase()} allocation set to KSh ${d.amount.toLocaleString()}.` };
}

export async function deleteAllocation(id: string) {
  const actor = await getActor();
  const row = await prisma.departmentBudget.findFirst({ where: { id, budget: { tenantId: actor.tenantId } }, include: { budget: true } });
  if (!row) return { success: false as const, error: "Allocation not found." };
  if (!EDITABLE.includes(row.budget.status)) return { success: false as const, error: "Allocations can only change while the budget is a draft or rejected." };
  await prisma.departmentBudget.deleteMany({ where: { id, budgetId: row.budgetId } });
  await audit(actor, "DELETE", "DepartmentBudget", id, { budgetId: row.budgetId, department: row.departmentName, amount: row.allocatedAmount });
  revalidatePath("/dashboard/finance/budget-planning", "layout");
  return { success: true as const, message: "Allocation removed." };
}
