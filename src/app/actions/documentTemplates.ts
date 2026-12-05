"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { DocumentType } from "@prisma/client";
import { requireTenantId } from "@/lib/tenant";

export async function getDocumentTemplates() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.documentTemplate.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    orderBy: { name: 'asc' }
  });
}

export async function createDocumentTemplate(data: { name: string; type: DocumentType }) {
  try {
    const tenantId = await requireTenantId();
    const name = String(data.name || "").trim();
    if (!name) return { success: false, error: "Template name is required." };
    if (!Object.values(DocumentType).includes(data.type)) return { success: false, error: "Choose a valid document type." };
    const result = await prisma.documentTemplate.create({
      data: {
        tenantId,
        name,
        type: data.type,
        showClassTeacherRemarks: true,
        showPrincipalRemarks: true,
        showAttendance: true,
        showBehavior: true,
        footerText: "This report card is generated electronically and is valid without a signature.",
      },
    });
    revalidatePath("/dashboard/settings/academic/documents");
    return { success: true, id: result.id, template: result };
  } catch (error: any) {
    console.error("createDocumentTemplate error:", error);
    return { success: false, error: "Failed to create template." };
  }
}

const TEMPLATE_FIELDS = ["name", "showClassTeacherRemarks", "showPrincipalRemarks", "showAttendance", "showBehavior", "footerText"];

export async function updateDocumentTemplate(id: string, data: any) {
  try {
    const tenantId = await requireTenantId();
    const clean: Record<string, any> = {};
    for (const k of TEMPLATE_FIELDS) if (data && k in data) clean[k] = data[k];
    if ("name" in clean && !String(clean.name || "").trim()) return { success: false, error: "Template name is required." };
    const res = await prisma.documentTemplate.updateMany({ where: { id, tenantId }, data: clean });
    if (res.count === 0) return { success: false, error: "Template not found." };
    revalidatePath("/dashboard/settings/academic/documents");
    return { success: true };
  } catch (error: any) {
    console.error("updateDocumentTemplate error:", error);
    return { success: false, error: "Failed to save template." };
  }
}
