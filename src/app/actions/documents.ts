'use server';

import prisma from '@/lib/prisma';
import { requireTenantId } from "@/lib/tenant";

// Exit details are stored as documents of this type (see actions/exits.ts); they are not
// admission documents, so this tab neither lists nor deletes them.
const EXIT_DOC_TYPE = "Exit Record";

// StudentDocument has no review-status column yet, so the status is kept as a readable tag
// at the end of the title, e.g. "Birth Certificate [Verified]". No tag means Pending.
const STATUSES = ["Pending", "Verified", "Rejected"] as const;
const TAG = /\s\[(Pending|Verified|Rejected)\]$/;

function splitTitle(title: string) {
  const m = TAG.exec(title || "");
  return { base: m ? title.slice(0, m.index) : title, status: (m?.[1] as (typeof STATUSES)[number]) || "Pending" };
}

export async function getStudentDocuments() {
  try {
    const tenantId = await requireTenantId();
    const docs = await prisma.studentDocument.findMany({
      where: { tenantId, documentType: { not: EXIT_DOC_TYPE } },
      include: { student: { select: { id: true, firstName: true, lastName: true, admissionNumber: true } } },
      orderBy: { uploadedAt: 'desc' }
    });
    return {
      success: true,
      data: docs.map(d => {
        const { base, status } = splitTitle(d.title);
        return { ...d, title: base, status };
      }),
    };
  } catch (error: any) {
    console.error("getStudentDocuments error:", error);
    return { success: false, error: "Failed to load documents.", data: [] as any[] };
  }
}

// Light student list for the "attach document" picker.
export async function getDocumentStudents() {
  try {
    const tenantId = await requireTenantId();
    const students = await prisma.student.findMany({
      where: { tenantId, status: { in: ['ACTIVE', 'SUSPENDED'] } },
      select: { id: true, firstName: true, lastName: true, admissionNumber: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    return { success: true, data: students };
  } catch (error: any) {
    console.error("getDocumentStudents error:", error);
    return { success: false, error: "Failed to load students.", data: [] as any[] };
  }
}

export async function uploadStudentDocument(data: { studentId: string, documentType: string, fileUrl: string, title?: string }) {
  try {
    const tenantId = await requireTenantId();
    const documentType = String(data.documentType || "").trim();
    const fileUrl = String(data.fileUrl || "").trim();
    if (!documentType || documentType === EXIT_DOC_TYPE) return { success: false, error: "Select a document type." };
    if (!/^https?:\/\/\S+$/i.test(fileUrl)) return { success: false, error: "Enter a full link to the document, starting with https://" };
    const student = await prisma.student.findFirst({ where: { id: data.studentId, tenantId }, select: { id: true } });
    if (!student) return { success: false, error: "Select a student." };
    const title = (String(data.title || "").trim() || documentType).replace(TAG, "");
    const doc = await prisma.studentDocument.create({
      data: { tenantId, studentId: student.id, documentType, fileUrl, title },
    });
    return { success: true, data: doc };
  } catch (error: any) {
    console.error("uploadStudentDocument error:", error);
    return { success: false, error: "Failed to save the document." };
  }
}

export async function setDocumentStatus(id: string, status: string) {
  try {
    const tenantId = await requireTenantId();
    if (!(STATUSES as readonly string[]).includes(status)) return { success: false, error: "Invalid status." };
    const doc = await prisma.studentDocument.findFirst({ where: { id, tenantId, documentType: { not: EXIT_DOC_TYPE } } });
    if (!doc) return { success: false, error: "Document not found." };
    const { base } = splitTitle(doc.title);
    await prisma.studentDocument.update({
      where: { id: doc.id },
      data: { title: status === "Pending" ? base : `${base} [${status}]` },
    });
    return { success: true };
  } catch (error: any) {
    console.error("setDocumentStatus error:", error);
    return { success: false, error: "Failed to update the document status." };
  }
}

export async function deleteStudentDocument(id: string) {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.studentDocument.deleteMany({ where: { id, tenantId, documentType: { not: EXIT_DOC_TYPE } } });
    if (res.count === 0) return { success: false, error: "Document not found." };
    return { success: true };
  } catch (error: any) {
    console.error("deleteStudentDocument error:", error);
    return { success: false, error: "Failed to delete the document." };
  }
}
