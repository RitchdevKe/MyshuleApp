"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampUpdate, audit } from "@/lib/ownership";

/** Schedules are stored on the report config only. There is no email gateway, so nothing is delivered automatically. */
export async function getScheduledReports() {
  const tenantId = await requireTenantId();
  const reports = await prisma.customReport.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
  return reports.filter((r) => {
    const config = r.config as any;
    return config && (config.scheduled === true || config.schedule);
  });
}

export async function updateReportSchedule(reportId: string, scheduleData: { frequency: string; recipients: string[]; format: string; status: string }) {
  const actor = await getActor();
  const report = await prisma.customReport.findFirst({ where: { id: reportId, tenantId: actor.tenantId } });
  if (!report) return { success: false, error: "Report not found" };
  const bad = (scheduleData.recipients || []).filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (bad.length) return { success: false, error: `Invalid email: ${bad.join(", ")}` };
  const currentConfig = (report.config as any) || {};
  const schedule = { ...scheduleData, deliveryNote: "Recorded only - no email gateway configured" };
  await prisma.customReport.updateMany({
    where: { id: reportId, tenantId: actor.tenantId },
    data: { config: { ...currentConfig, scheduled: scheduleData.status !== "Paused", schedule }, ...stampUpdate(actor) },
  });
  await audit(actor, "UPDATE", "CustomReport", reportId, { schedule: scheduleData.frequency });
  return { success: true };
}

export async function pauseSchedule(reportId: string, isPaused: boolean) {
  const actor = await getActor();
  const report = await prisma.customReport.findFirst({ where: { id: reportId, tenantId: actor.tenantId } });
  if (!report) return { success: false, error: "Report not found" };
  const currentConfig = (report.config as any) || {};
  await prisma.customReport.updateMany({
    where: { id: reportId, tenantId: actor.tenantId },
    data: {
      config: { ...currentConfig, scheduled: !isPaused, schedule: { ...(currentConfig.schedule || {}), status: isPaused ? "Paused" : "Active" } },
      ...stampUpdate(actor),
    },
  });
  await audit(actor, isPaused ? "PAUSE" : "RESUME", "CustomReport", reportId);
  return { success: true };
}

export async function getAllCustomReports() {
  const tenantId = await requireTenantId();
  return prisma.customReport.findMany({ where: { tenantId, type: { not: "TEMPLATE" } }, orderBy: { name: "asc" } });
}
