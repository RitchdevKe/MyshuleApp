import React from "react";
import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";
import FinanceOverviewClient from "./FinanceOverviewClient";
import { loadOverview } from "./data";

export const dynamic = "force-dynamic";

export default async function FinanceOverviewPage({ searchParams }: { searchParams: Promise<{ year?: string; term?: string }> }) {
  const sp = await searchParams;
  const actor = await getActor();
  let year = sp.year;
  if (!year) {
    const current = await prisma.academicYear.findFirst({ where: { tenantId: actor.tenantId, isActiveYear: true }, select: { name: true } });
    year = current?.name ?? String(new Date().getFullYear());
  }
  const data = await loadOverview(actor.tenantId, year, sp.term || "all");
  return <FinanceOverviewClient data={data} />;
}
