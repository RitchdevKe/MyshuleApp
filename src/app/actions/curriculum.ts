"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

export async function getCurriculumOverview() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const [totalSubjects, allocations, exams, recentExams, activeTerms] = await Promise.all([
    prisma.subject.count({ where: { tenantId: DEFAULT_TENANT_ID } }),
    prisma.subjectAllocation.findMany({
      where: { tenantId: DEFAULT_TENANT_ID },
      distinct: ['subjectId'],
      select: { subjectId: true }
    }),
    prisma.exam.count({ where: { tenantId: DEFAULT_TENANT_ID } }),
    prisma.exam.findMany({
      where: { tenantId: DEFAULT_TENANT_ID },
      orderBy: { startDate: 'desc' },
      take: 5,
      include: { academicTerm: true }
    }),
    prisma.academicTerm.findMany({
      where: { tenantId: DEFAULT_TENANT_ID, isActiveTerm: true }
    })
  ]);

  const coverage = totalSubjects > 0 ? Math.round((allocations.length / totalSubjects) * 100) : 0;

  const topSubjects = await prisma.subject.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    include: {
      _count: { select: { allocations: true } }
    },
    orderBy: {
      allocations: { _count: 'desc' }
    },
    take: 4
  });

  return {
    totalSubjects,
    coverage,
    totalExams: exams,
    recentExams,
    topSubjects,
    activeTerm: activeTerms.length > 0 ? activeTerms[0] : null
  };
}

export async function getExams() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.exam.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    include: { academicTerm: true, _count: { select: { examResults: true } } },
    orderBy: { startDate: 'asc' }
  });
}

export async function getAcademicTerms() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.academicTerm.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    orderBy: { startDate: 'asc' }
  });
}

const EXAM_PATHS = ["/dashboard/academics/curriculum/setup", "/dashboard/academics/curriculum", "/dashboard/academics/assessment", "/dashboard/academics/assessment/continuous"];
const EXAM_STATUSES = ["Draft", "Scheduled", "Marking", "Published"];
const EXAM_CATEGORIES = ["Main Exam", "CAT", "Quiz", "Mock"];

// classId / subjectId / status are optional: leave them out to keep the stored values.
type ExamInput = { name: string; academicTermId: string; startDate: string; endDate: string; category?: string; classId?: string | null; subjectId?: string | null; status?: string };

async function cleanExam(tenantId: string, data: ExamInput) {
  const name = String(data.name || "").trim();
  if (!name) return { error: "Exam name is required." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.startDate || "") || !/^\d{4}-\d{2}-\d{2}$/.test(data.endDate || "")) {
    return { error: "Choose a start and end date." };
  }
  const startDate = new Date(`${data.startDate}T00:00:00`);
  const endDate = new Date(`${data.endDate}T00:00:00`);
  if (endDate < startDate) return { error: "The end date cannot be before the start date." };
  const term = await prisma.academicTerm.findFirst({ where: { id: data.academicTermId, tenantId } });
  if (!term) return { error: "Select a valid academic term." };
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (data.startDate < day(term.startDate) || data.endDate > day(term.endDate)) {
    return { error: `Exam dates must fall within ${term.name} (${day(term.startDate)} to ${day(term.endDate)}).` };
  }
  const category = EXAM_CATEGORIES.includes(data.category || "") ? data.category! : "Main Exam";
  const extra: { classId?: string | null; subjectId?: string | null; status?: string } = {};
  if (data.classId !== undefined) {
    if (data.classId) {
      const cls = await prisma.class.findFirst({ where: { id: data.classId, tenantId }, select: { id: true } });
      if (!cls) return { error: "Select a valid class." };
    }
    extra.classId = data.classId || null;
  }
  if (data.subjectId !== undefined) {
    if (data.subjectId) {
      const sub = await prisma.subject.findFirst({ where: { id: data.subjectId, tenantId }, select: { id: true } });
      if (!sub) return { error: "Select a valid subject." };
    }
    extra.subjectId = data.subjectId || null;
  }
  if (data.status !== undefined) {
    if (!EXAM_STATUSES.includes(data.status)) return { error: "Choose a valid status." };
    extra.status = data.status;
  }
  return { data: { name, academicTermId: term.id, startDate, endDate, category, ...extra } };
}

export async function createExam(input: ExamInput) {
  try {
    const tenantId = await requireTenantId();
    const v = await cleanExam(tenantId, input);
    if ("error" in v) return { success: false, error: v.error };
    const dupe = await prisma.exam.findFirst({
      where: { tenantId, academicTermId: v.data!.academicTermId, name: { equals: v.data!.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (dupe) return { success: false, error: "An exam with that name already exists in this term." };
    const result = await prisma.exam.create({ data: { tenantId, ...v.data! } });
    EXAM_PATHS.forEach((p) => revalidatePath(p));
    return { success: true, id: result.id };
  } catch (error) {
    console.error("createExam error:", error);
    return { success: false, error: "Failed to create the exam." };
  }
}

export async function updateExam(id: string, input: ExamInput) {
  try {
    const tenantId = await requireTenantId();
    const existing = await prisma.exam.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!existing) return { success: false, error: "Exam not found." };
    const v = await cleanExam(tenantId, input);
    if ("error" in v) return { success: false, error: v.error };
    const dupe = await prisma.exam.findFirst({
      where: { tenantId, id: { not: id }, academicTermId: v.data!.academicTermId, name: { equals: v.data!.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (dupe) return { success: false, error: "An exam with that name already exists in this term." };
    await prisma.exam.update({ where: { id }, data: v.data! });
    EXAM_PATHS.forEach((p) => revalidatePath(p));
    return { success: true };
  } catch (error) {
    console.error("updateExam error:", error);
    return { success: false, error: "Failed to update the exam." };
  }
}

export async function deleteExam(id: string) {
  try {
    const tenantId = await requireTenantId();
    const exam = await prisma.exam.findFirst({
      where: { id, tenantId },
      select: { id: true, name: true, _count: { select: { examResults: true, reportCards: true } } },
    });
    if (!exam) return { success: false, error: "Exam not found." };
    const { examResults, reportCards } = exam._count;
    if (examResults || reportCards) {
      return { success: false, error: `Cannot delete ${exam.name}: it has ${examResults} mark(s) and ${reportCards} report card(s). Deleting it would erase them.` };
    }
    await prisma.exam.delete({ where: { id: exam.id } });
    EXAM_PATHS.forEach((p) => revalidatePath(p));
    return { success: true };
  } catch (error) {
    console.error("deleteExam error:", error);
    return { success: false, error: "Failed to delete the exam." };
  }
}
