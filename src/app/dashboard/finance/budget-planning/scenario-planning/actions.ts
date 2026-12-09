"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, audit } from "@/lib/ownership";

/** Saves a what-if scenario: the budget total adjusted by a percentage (e.g. -10 for a 10% cut). */
export async function saveScenarioAction(d: { budgetId: string; name: string; description?: string; adjustmentPct: number }) {
  const actor = await getActor();
  const fe: Record<string, string> = {};
  if (!d.budgetId) fe.budgetId = "Choose a budget.";
  if (!d.name?.trim()) fe.name = "Scenario name is required.";
  if (isNaN(d.adjustmentPct) || d.adjustmentPct < -100 || d.adjustmentPct > 200) fe.adjustmentPct = "Use a change between -100% and +200%.";
  if (Object.keys(fe).length) return { success: false as const, error: "Please fix the highlighted fields.", fieldErrors: fe };
  const b = await prisma.budget.findFirst({ where: { id: d.budgetId, tenantId: actor.tenantId } });
  if (!b) return { success: false as const, error: "Budget not found." };
  const adjustedAmount = Math.round(b.totalAmount * (1 + d.adjustmentPct / 100) * 100) / 100;
  const s = await prisma.budgetScenario.create({
    data: { budgetId: b.id, ...stampCreate(actor), name: d.name.trim(), description: [`${d.adjustmentPct >= 0 ? "+" : ""}${d.adjustmentPct}% on KSh ${b.totalAmount.toLocaleString()}`, d.description?.trim()].filter(Boolean).join(" - "), adjustedAmount },
  });
  await audit(actor, "CREATE", "BudgetScenario", s.id, { budgetId: b.id, adjustmentPct: d.adjustmentPct, adjustedAmount });
  revalidatePath("/dashboard/finance/budget-planning", "layout");
  return { success: true as const, message: `Scenario "${s.name}" saved: KSh ${adjustedAmount.toLocaleString()}.` };
}

export async function deleteScenarioAction(id: string) {
  const actor = await getActor();
  const s = await prisma.budgetScenario.findFirst({ where: { id, budget: { tenantId: actor.tenantId } } });
  if (!s) return { success: false as const, error: "Scenario not found." };
  await prisma.budgetScenario.deleteMany({ where: { id, budgetId: s.budgetId } });
  await audit(actor, "DELETE", "BudgetScenario", id, { name: s.name });
  revalidatePath("/dashboard/finance/budget-planning", "layout");
  return { success: true as const, message: "Scenario deleted." };
}
