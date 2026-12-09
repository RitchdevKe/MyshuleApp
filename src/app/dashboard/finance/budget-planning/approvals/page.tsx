import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import ApprovalsClient from "./ApprovalsClient";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const approvals = await prisma.budgetApproval.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 200 });
  const budgets = await prisma.budget.findMany({ where: { tenantId, id: { in: approvals.map((a) => a.budgetId) } }, include: { financialYear: { select: { name: true } }, departments: { select: { departmentName: true, allocatedAmount: true } } } });
  const byId = new Map(budgets.map((b) => [b.id, b]));
  const names = await userNames(tenantId, approvals.flatMap((a) => [a.createdById, a.updatedById]));
  return (
    <ApprovalsClient
      approvals={approvals.map((a) => {
        const b = byId.get(a.budgetId);
        return {
          id: a.id,
          budgetName: b?.name ?? "(deleted budget)",
          financialYear: b?.financialYear.name ?? "",
          amount: b?.totalAmount ?? 0,
          departments: b?.departments.map((d) => `${d.departmentName.charAt(0)}${d.departmentName.slice(1).toLowerCase()} ${d.allocatedAmount.toLocaleString("en-KE")}`).join(", ") ?? "",
          requestedBy: (a.createdById && names.get(a.createdById)) || a.requestedBy,
          requestedAt: a.createdAt.toISOString(),
          status: a.status,
          decidedBy: a.status !== "PENDING" && a.updatedById ? names.get(a.updatedById) ?? null : null,
          decidedAt: a.status !== "PENDING" ? a.updatedAt.toISOString() : null,
          notes: a.notes,
        };
      })}
    />
  );
}
