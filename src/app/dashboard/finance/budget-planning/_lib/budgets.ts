import prisma from "@/lib/prisma";
import { userNames } from "@/lib/ownership";
import { postedExpenses } from "../../banking-cash/_lib/ledger-read";

/** Staff Department enum values used as budget departments. */
export const DEPARTMENTS = ["ACADEMICS", "ADMINISTRATION", "TRANSPORT", "KITCHEN", "SUPPORT"] as const;
export const deptLabel = (d: string) => d.charAt(0) + d.slice(1).toLowerCase();
export const EDITABLE = ["DRAFT", "REJECTED"];

/**
 * Budgets with live actuals. Actual spend is the total of POSTED journal lines on EXPENSE accounts
 * within the budget's financial year. There is no account-to-department mapping in the schema, so
 * department-level actuals are not available (reported as such, never invented).
 */
export async function loadBudgets(tenantId: string) {
  const budgets = await prisma.budget.findMany({
    where: { tenantId },
    include: { financialYear: true, departments: { orderBy: { departmentName: "asc" } }, scenarios: { orderBy: { createdAt: "desc" } } },
    orderBy: [{ financialYear: { startDate: "desc" } }, { createdAt: "desc" }],
  });
  const fyActuals = new Map<string, number>();
  for (const b of budgets) {
    if (!fyActuals.has(b.financialYearId)) fyActuals.set(b.financialYearId, await postedExpenses(tenantId, b.financialYear.startDate, b.financialYear.endDate));
  }
  const names = await userNames(tenantId, budgets.flatMap((b) => [b.createdById, b.updatedById, ...b.departments.map((d) => d.createdById), ...b.scenarios.map((s) => s.createdById)]));
  return budgets.map((b) => ({
    id: b.id,
    name: b.name,
    status: b.status,
    totalAmount: b.totalAmount,
    financialYearId: b.financialYearId,
    financialYear: b.financialYear.name,
    fyStart: b.financialYear.startDate.toISOString(),
    fyEnd: b.financialYear.endDate.toISOString(),
    actual: fyActuals.get(b.financialYearId) ?? 0,
    allocated: b.departments.reduce((s, d) => s + d.allocatedAmount, 0),
    createdBy: b.createdById ? names.get(b.createdById) ?? null : null,
    departments: b.departments.map((d) => ({ id: d.id, departmentName: d.departmentName, allocatedAmount: d.allocatedAmount, createdBy: d.createdById ? names.get(d.createdById) ?? null : null })),
    scenarios: b.scenarios.map((s) => ({ id: s.id, name: s.name, description: s.description, adjustedAmount: s.adjustedAmount, createdAt: s.createdAt.toISOString(), createdBy: s.createdById ? names.get(s.createdById) ?? null : null })),
  }));
}

export type BudgetView = Awaited<ReturnType<typeof loadBudgets>>[number];
