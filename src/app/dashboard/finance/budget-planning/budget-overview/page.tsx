import React from "react";
import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";
import { loadBudgets } from "../_lib/budgets";
import BudgetOverviewClient from "./BudgetOverviewClient";

export const dynamic = "force-dynamic";

export default async function BudgetOverviewPage() {
  const actor = await getActor();
  const [budgets, fys] = await Promise.all([
    loadBudgets(actor.tenantId),
    prisma.financialYear.findMany({ where: { tenantId: actor.tenantId }, orderBy: { startDate: "desc" }, select: { id: true, name: true, startDate: true, endDate: true, isClosed: true } }),
  ]);
  const y = new Date().getFullYear();
  const covered = (yr: number) => fys.some((f) => f.startDate <= new Date(yr, 6, 1) && f.endDate >= new Date(yr, 6, 1));
  const fyOptions = [
    ...fys.filter((f) => !f.isClosed).map((f) => ({ value: f.id, label: f.name })),
    ...[y, y + 1].filter((yr) => !covered(yr)).map((yr) => ({ value: `year:${yr}`, label: `FY ${yr} (new)` })),
  ];
  return <BudgetOverviewClient budgets={budgets} fyOptions={fyOptions} />;
}
