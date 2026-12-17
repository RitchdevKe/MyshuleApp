"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, audit } from "@/lib/ownership";

export async function getTemplates() {
  const tenantId = await requireTenantId();
  return prisma.customReport.findMany({ where: { tenantId, type: "TEMPLATE" }, orderBy: { createdAt: "desc" } });
}

export async function createReportFromTemplate(templateId: string) {
  const actor = await getActor();
  const template = await prisma.customReport.findFirst({ where: { id: templateId, tenantId: actor.tenantId, type: "TEMPLATE" } });
  if (!template) throw new Error("Template not found");
  const cfg = (template.config as any) || {};
  const newReport = await prisma.customReport.create({
    data: {
      tenantId: actor.tenantId,
      ...stampCreate(actor),
      createdBy: actor.name,
      name: `Copy of ${template.name}`,
      description: template.description,
      type: cfg.reportType || "FINANCIAL",
      config: { sources: Array.isArray(cfg.sources) ? cfg.sources : [] },
    },
  });
  await audit(actor, "CREATE", "CustomReport", newReport.id, { fromTemplate: templateId });
  return { success: true, reportId: newReport.id };
}
