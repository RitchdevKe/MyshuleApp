import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import FinancialYearClient from "./FinancialYearClient";

export const dynamic = "force-dynamic";

export default async function FinancialYearPage() {
  const actor = await getActor();
  const years = await prisma.financialYear.findMany({
    where: { tenantId: actor.tenantId },
    orderBy: { startDate: "desc" },
    include: { _count: { select: { journalEntries: true, budgets: true } } },
  });
  const names = await userNames(actor.tenantId, years.map((y) => y.createdById));
  const financialYears = years.map((y) => ({
    id: y.id,
    name: y.name,
    startDate: y.startDate.toISOString(),
    endDate: y.endDate.toISOString(),
    isClosed: y.isClosed,
    entries: y._count.journalEntries,
    budgets: y._count.budgets,
    addedBy: y.createdById ? names.get(y.createdById) ?? null : null,
  }));
  return <FinancialYearClient financialYears={financialYears} />;
}
