"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { REPORT_SOURCES } from "../_lib/run";

export async function saveCustomReport(data: { id?: string; name: string; description: string; type: string; config: any }) {
  try {
    const actor = await getActor();
    const name = (data.name ?? "").trim();
    if (!name) return { success: false, error: "Report name is required" };
    const sources = Array.isArray(data.config?.sources)
      ? [...new Set((data.config.sources as unknown[]).filter((s): s is string => typeof s === "string" && (REPORT_SOURCES as readonly string[]).includes(s)))]
      : [];
    if (sources.length === 0) return { success: false, error: "Add at least one data source" };
    const type = ["FINANCIAL", "ACADEMIC", "OPERATIONAL", "ATTENDANCE"].includes(data.type) ? data.type : "FINANCIAL";

    if (data.id) {
      const existing = await prisma.customReport.findFirst({ where: { id: data.id, tenantId: actor.tenantId } });
      if (!existing) return { success: false, error: "Report not found" };
      const config = { ...((existing.config as any) || {}), sources };
      await prisma.customReport.updateMany({
        where: { id: data.id, tenantId: actor.tenantId },
        data: { name, description: data.description || null, type, config, ...stampUpdate(actor) },
      });
      await audit(actor, "UPDATE", "CustomReport", data.id, { name, sources });
      return { success: true, reportId: data.id };
    }

    const report = await prisma.customReport.create({
      data: {
        tenantId: actor.tenantId,
        ...stampCreate(actor),
        createdBy: actor.name,
        name,
        description: data.description || null,
        type,
        config: { sources },
      },
    });
    await audit(actor, "CREATE", "CustomReport", report.id, { name, sources });
    return { success: true, reportId: report.id };
  } catch (error: any) {
    console.error("Error saving custom report:", error);
    return { success: false, error: error.message };
  }
}

export async function getCustomReportForEdit(id: string) {
  const actor = await getActor();
  const r = await prisma.customReport.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!r) return null;
  const c = (r.config as any) || {};
  return { id: r.id, name: r.name, description: r.description ?? "", type: r.type, sources: Array.isArray(c.sources) ? (c.sources as string[]) : [] };
}
