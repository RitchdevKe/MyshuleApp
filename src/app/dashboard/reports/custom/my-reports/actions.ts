"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, audit } from "@/lib/ownership";
import { runSources } from "../_lib/run";

export async function getMyReports() {
  const tenantId = await requireTenantId();
  return prisma.customReport.findMany({
    where: { tenantId, type: { not: "TEMPLATE" } },
    orderBy: { createdAt: "desc" },
  });
}

export async function deleteReport(reportId: string) {
  const actor = await getActor();
  const res = await prisma.customReport.deleteMany({ where: { id: reportId, tenantId: actor.tenantId } });
  if (res.count === 0) return { success: false, error: "Report not found" };
  await audit(actor, "DELETE", "CustomReport", reportId);
  return { success: true };
}

/** Runs a saved report against the signed-in school's data only. */
export async function runReport(reportId: string) {
  const tenantId = await requireTenantId();
  const report = await prisma.customReport.findFirst({ where: { id: reportId, tenantId } });
  if (!report) return { success: false as const, error: "Report not found" };
  const tables = await runSources(tenantId, ((report.config as any) || {}).sources);
  return { success: true as const, tables, generatedAt: new Date().toISOString() };
}
