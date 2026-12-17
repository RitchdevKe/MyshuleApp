"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampUpdate, audit } from "@/lib/ownership";

/** Reports marked shared within this school. Sharing is a flag only; nothing is emailed. */
export async function getSharedReports() {
  try {
    const tenantId = await requireTenantId();
    const reports = await prisma.customReport.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
    return { success: true, data: reports.filter((r) => (r.config as any)?.shared === true) };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function revokeShare(id: string) {
  try {
    const actor = await getActor();
    const report = await prisma.customReport.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!report) return { success: false, error: "Report not found" };
    const config = { ...((report.config as any) || {}), shared: false };
    await prisma.customReport.updateMany({ where: { id, tenantId: actor.tenantId }, data: { config, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "CustomReport", id, { shared: false });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
