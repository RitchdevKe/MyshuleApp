"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

export async function deleteDocumentTemplate(id: string) {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.documentTemplate.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Template not found." };
    revalidatePath("/dashboard/settings/academic/documents");
    return { success: true };
  } catch (error: any) {
    console.error("deleteDocumentTemplate error:", error);
    return { success: false, error: "Failed to delete template." };
  }
}

export async function setDefaultDocumentTemplate(id: string, _type?: string) {
  try {
    const tenantId = await requireTenantId();
    const template = await prisma.documentTemplate.findFirst({ where: { id, tenantId } });
    if (!template) return { success: false, error: "Template not found." };
    await prisma.$transaction([
      prisma.documentTemplate.updateMany({ where: { tenantId, type: template.type }, data: { isDefault: false } }),
      prisma.documentTemplate.update({ where: { id: template.id }, data: { isDefault: true } }),
    ]);
    revalidatePath("/dashboard/settings/academic/documents");
    return { success: true };
  } catch (error: any) {
    console.error("setDefaultDocumentTemplate error:", error);
    return { success: false, error: "Failed to set default template." };
  }
}
