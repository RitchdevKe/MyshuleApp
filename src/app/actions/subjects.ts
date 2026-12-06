"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

const SUBJECT_PATHS = [
  "/dashboard/settings/academic/subjects",
  "/dashboard/academics/curriculum/learning-areas",
  "/dashboard/academics/curriculum/subjects",
];

function revalidateSubjects() {
  for (const p of SUBJECT_PATHS) revalidatePath(p);
}

function cleanSubject(data: { name: string; code: string; isCoreSubject: boolean }) {
  return {
    name: String(data.name || "").trim(),
    code: String(data.code || "").trim().toUpperCase(),
    isCoreSubject: !!data.isCoreSubject,
  };
}

export async function getSubjects() {
  const tenantId = await requireTenantId();
  return await prisma.subject.findMany({
    where: { tenantId },
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: {
          examResults: true,
          allocations: true,
          competencies: true,
          lessonPlans: true,
          // Weekly lessons = timetable slots in the active term.
          timetableSlots: { where: { academicTerm: { isActiveTerm: true } } },
        },
      },
    },
  });
}

export async function createSubject(data: { name: string; code: string; isCoreSubject: boolean }) {
  try {
    const tenantId = await requireTenantId();
    const clean = cleanSubject(data);
    if (!clean.name || !clean.code) return { success: false, error: "Subject name and code are required." };
    const result = await prisma.subject.create({ data: { tenantId, ...clean } });
    revalidateSubjects();
    return { success: true, id: result.id };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "A subject with that code already exists." };
    console.error("createSubject error:", error);
    return { success: false, error: "Failed to create subject." };
  }
}

export async function updateSubject(id: string, data: { name: string; code: string; isCoreSubject: boolean }) {
  try {
    const tenantId = await requireTenantId();
    const clean = cleanSubject(data);
    if (!clean.name || !clean.code) return { success: false, error: "Subject name and code are required." };
    const res = await prisma.subject.updateMany({ where: { id, tenantId }, data: clean });
    if (res.count === 0) return { success: false, error: "Subject not found." };
    revalidateSubjects();
    return { success: true };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "A subject with that code already exists." };
    console.error("updateSubject error:", error);
    return { success: false, error: "Failed to update subject." };
  }
}

export async function deleteSubject(id: string) {
  try {
    const tenantId = await requireTenantId();
    const subject = await prisma.subject.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { examResults: true, allocations: true, timetableSlots: true, lessonPlans: true, assignments: true } } },
    });
    if (!subject) return { success: false, error: "Subject not found." };
    const c = subject._count;
    if (c.examResults || c.allocations) {
      return {
        success: false,
        error: `Cannot delete ${subject.name}: it has ${c.examResults} exam result(s) and ${c.allocations} teacher allocation(s). Deleting it would erase those records.`,
      };
    }
    const linked = c.timetableSlots + c.lessonPlans + c.assignments;
    if (linked) {
      return { success: false, error: `Cannot delete ${subject.name}: it is used by ${c.timetableSlots} timetable lesson(s), ${c.lessonPlans} lesson plan(s) and ${c.assignments} assignment(s).` };
    }
    await prisma.subject.delete({ where: { id: subject.id } });
    revalidateSubjects();
    return { success: true };
  } catch (error: any) {
    console.error("deleteSubject error:", error);
    return { success: false, error: "Failed to delete subject." };
  }
}
