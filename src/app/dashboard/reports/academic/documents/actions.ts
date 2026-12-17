"use server";

import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, audit } from "@/lib/ownership";

export async function getDocumentTemplates() {
  const tenantId = await requireTenantId();
  return prisma.documentTemplate.findMany({ where: { tenantId }, orderBy: { name: "asc" } });
}

export async function getRecentDocuments() {
  const tenantId = await requireTenantId();
  return prisma.studentDocument.findMany({
    where: { tenantId, fileUrl: { startsWith: "/dashboard/reports/academic/documents/print/" } },
    include: { student: { select: { firstName: true, lastName: true, admissionNumber: true } } },
    orderBy: { uploadedAt: "desc" },
    take: 50,
  });
}

/**
 * Generates one document per active student of the class. Each document opens a printable
 * page built from the student's real results/attendance for the term (no placeholder files).
 */
export async function generateDocumentBatch(templateId: string, classId: string, termId: string) {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  if (!classId) return { success: false, error: "Choose a class in the Global Filter first." };

  const [template, cls, term] = await Promise.all([
    prisma.documentTemplate.findFirst({ where: { id: templateId, tenantId } }),
    prisma.class.findFirst({ where: { id: classId, tenantId }, select: { id: true, name: true } }),
    termId ? prisma.academicTerm.findFirst({ where: { id: termId, tenantId }, select: { id: true, name: true, academicYearId: true } }) : null,
  ]);
  if (!template) return { success: false, error: "Template not found for this school." };
  if (!cls) return { success: false, error: "Class not found for this school." };
  if (template.type !== "LEAVING_CERTIFICATE" && !term) return { success: false, error: "Choose a term in the Global Filter first." };

  const students = await prisma.student.findMany({
    where: {
      tenantId, status: "ACTIVE",
      enrollments: { some: { tenantId, classId: cls.id, ...(term ? { academicYearId: term.academicYearId } : {}) } },
    },
    select: { id: true },
  });
  if (students.length === 0) return { success: false, error: `No active students enrolled in ${cls.name}${term ? " for that year" : ""}.` };

  const title = `${template.name} - ${cls.name}${term ? ` - ${term.name}` : ""}`;
  const rows = students.map(st => {
    const id = randomUUID();
    return {
      id, tenantId, studentId: st.id, title, documentType: template.type,
      fileUrl: `/dashboard/reports/academic/documents/print/${id}${term ? `?term=${term.id}` : ""}`,
    };
  });
  const created = await prisma.studentDocument.createMany({ data: rows });
  await audit(actor, "CREATE", "StudentDocument", null, {
    batch: title, templateId: template.id, classId: cls.id, termId: term?.id ?? null, count: created.count,
  });
  return { success: true, count: created.count, title };
}
