"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getSchedulingStats } from "@/app/actions/scheduling"; 
import { getAssessmentStats } from "@/app/actions/assessment";
import { getResourcesStats } from "@/app/actions/resources";

export async function getAcademicYears() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.academicYear.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    orderBy: { startDate: "desc" },
    include: {
      terms: {
        orderBy: { startDate: "asc" }
      }
    }
  });
}

const CALENDAR_PATHS = [
  "/dashboard/settings/academic/calendar",
  "/dashboard/settings/academic/setup",
  "/dashboard/registration/school-structure/academic",
  "/dashboard/academics/curriculum/calendar",
  "/dashboard/academics/scheduling/calendar",
];

function revalidateCalendar() {
  for (const p of CALENDAR_PATHS) revalidatePath(p);
}

function validatePeriod(data: { name?: string; startDate?: Date | string; endDate?: Date | string }) {
  if (!String(data.name || "").trim()) return "Name is required.";
  const start = new Date(data.startDate as any);
  const end = new Date(data.endDate as any);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return "Valid start and end dates are required.";
  if (end <= start) return "End date must be after the start date.";
  return null;
}

export async function createAcademicYear(data: { name: string; startDate: Date; endDate: Date }) {
  try {
    const tenantId = await requireTenantId();
    const invalid = validatePeriod(data);
    if (invalid) return { success: false, error: invalid };
    const result = await prisma.academicYear.create({
      data: {
        tenantId,
        name: data.name.trim(),
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
      },
    });
    revalidateCalendar();
    return { success: true, id: result.id };
  } catch (error: any) {
    console.error("createAcademicYear error:", error);
    return { success: false, error: "Failed to create academic year." };
  }
}

export async function createAcademicTerm(data: { academicYearId: string; name: string; startDate: Date; endDate: Date }) {
  try {
    const tenantId = await requireTenantId();
    const invalid = validatePeriod(data);
    if (invalid) return { success: false, error: invalid };
    const year = await prisma.academicYear.findFirst({ where: { id: data.academicYearId, tenantId } });
    if (!year) return { success: false, error: "Academic year not found." };
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    if (start < year.startDate || end > year.endDate) {
      return { success: false, error: `Term dates must fall within ${year.name}.` };
    }
    const result = await prisma.academicTerm.create({
      data: { tenantId, academicYearId: year.id, name: data.name.trim(), startDate: start, endDate: end },
    });
    revalidateCalendar();
    return { success: true, id: result.id };
  } catch (error: any) {
    console.error("createAcademicTerm error:", error);
    return { success: false, error: "Failed to create term." };
  }
}

export async function setActiveAcademicYear(id: string) {
  try {
    const tenantId = await requireTenantId();
    const year = await prisma.academicYear.findFirst({ where: { id, tenantId } });
    if (!year) return { success: false, error: "Academic year not found." };
    await prisma.$transaction([
      prisma.academicYear.updateMany({ where: { tenantId }, data: { isActiveYear: false } }),
      prisma.academicYear.update({ where: { id: year.id }, data: { isActiveYear: true } }),
    ]);
    revalidateCalendar();
    return { success: true };
  } catch (error: any) {
    console.error("setActiveAcademicYear error:", error);
    return { success: false, error: "Failed to set the active year." };
  }
}

export async function setActiveAcademicTerm(id: string) {
  try {
    const tenantId = await requireTenantId();
    const term = await prisma.academicTerm.findFirst({ where: { id, tenantId } });
    if (!term) return { success: false, error: "Term not found." };
    await prisma.$transaction([
      prisma.academicTerm.updateMany({ where: { tenantId }, data: { isActiveTerm: false } }),
      prisma.academicTerm.update({ where: { id: term.id }, data: { isActiveTerm: true } }),
    ]);
    revalidateCalendar();
    return { success: true };
  } catch (error: any) {
    console.error("setActiveAcademicTerm error:", error);
    return { success: false, error: "Failed to set the active term." };
  }
}

export async function updateAcademicYear(id: string, data: { name: string; startDate: Date; endDate: Date }) {
  try {
    const tenantId = await requireTenantId();
    const invalid = validatePeriod(data);
    if (invalid) return { success: false, error: invalid };
    const res = await prisma.academicYear.updateMany({
      where: { id, tenantId },
      data: { name: data.name.trim(), startDate: new Date(data.startDate), endDate: new Date(data.endDate) },
    });
    if (res.count === 0) return { success: false, error: "Academic year not found." };
    revalidateCalendar();
    return { success: true };
  } catch (error: any) {
    console.error("updateAcademicYear error:", error);
    return { success: false, error: "Failed to update academic year." };
  }
}

export async function deleteAcademicYear(id: string) {
  try {
    const tenantId = await requireTenantId();
    const year = await prisma.academicYear.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { terms: true, enrollments: true, feeStructures: true, allocations: true } } },
    });
    if (!year) return { success: false, error: "Academic year not found." };
    if (year.isActiveYear) return { success: false, error: "You cannot delete the active academic year. Set another year active first." };
    const c = year._count;
    if (c.terms || c.enrollments || c.feeStructures || c.allocations) {
      return {
        success: false,
        error: `Cannot delete ${year.name}: it still has ${c.terms} term(s), ${c.enrollments} enrollment(s), ${c.feeStructures} fee structure(s) and ${c.allocations} subject allocation(s). Remove those first.`,
      };
    }
    await prisma.academicYear.delete({ where: { id: year.id } });
    revalidateCalendar();
    return { success: true };
  } catch (error: any) {
    console.error("deleteAcademicYear error:", error);
    return { success: false, error: "Failed to delete academic year." };
  }
}

export async function updateAcademicTerm(id: string, data: { name: string; startDate: Date; endDate: Date }) {
  try {
    const tenantId = await requireTenantId();
    const invalid = validatePeriod(data);
    if (invalid) return { success: false, error: invalid };
    const res = await prisma.academicTerm.updateMany({
      where: { id, tenantId },
      data: { name: data.name.trim(), startDate: new Date(data.startDate), endDate: new Date(data.endDate) },
    });
    if (res.count === 0) return { success: false, error: "Term not found." };
    revalidateCalendar();
    return { success: true };
  } catch (error: any) {
    console.error("updateAcademicTerm error:", error);
    return { success: false, error: "Failed to update term." };
  }
}

export async function deleteAcademicTerm(id: string) {
  try {
    const tenantId = await requireTenantId();
    const term = await prisma.academicTerm.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { exams: true, invoices: true, attendanceRegisters: true } } },
    });
    if (!term) return { success: false, error: "Term not found." };
    if (term.isActiveTerm) return { success: false, error: "You cannot delete the active term. Set another term active first." };
    const c = term._count;
    if (c.exams || c.invoices || c.attendanceRegisters) {
      return {
        success: false,
        error: `Cannot delete ${term.name}: it has ${c.exams} exam(s), ${c.invoices} invoice(s) and ${c.attendanceRegisters} attendance register(s) linked to it.`,
      };
    }
    await prisma.academicTerm.delete({ where: { id: term.id } });
    revalidateCalendar();
    return { success: true };
  } catch (error: any) {
    console.error("deleteAcademicTerm error:", error);
    return { success: false, error: "Failed to delete term." };
  }
}

export async function getSubjects() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.subject.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    orderBy: { name: "asc" }
  });
}

export async function createSubject(data: { name: string; code: string; isCoreSubject: boolean }) {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const result = await prisma.subject.create({
    data: {
      tenantId: DEFAULT_TENANT_ID,
      ...data
    }
  });
  revalidatePath("/dashboard/settings/academic/subjects");
  return { success: true, id: result.id };
}

export async function deleteSubject(id: string) {
  await prisma.subject.delete({ where: { id } });
  revalidatePath("/dashboard/settings/academic/subjects");
  return { success: true };
}

export async function getGradingScales() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.gradingScale.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    include: {
      ranges: {
        orderBy: { minScore: "desc" }
      }
    }
  });
}

export async function createGradingScale(data: { name: string; scaleType: any }) {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const result = await prisma.gradingScale.create({
    data: {
      tenantId: DEFAULT_TENANT_ID,
      ...data
    }
  });
  revalidatePath("/dashboard/settings/academic/grading");
  return { success: true, id: result.id };
}

export async function createGradingScaleRange(data: { gradingScaleId: string; gradeLabel: string; minScore: number; maxScore: number; defaultRemarks?: string }) {
  const result = await prisma.gradingScaleRange.create({
    data
  });
  revalidatePath("/dashboard/settings/academic/grading");
  return { success: true, id: result.id };
}

export async function deleteGradingScale(id: string) {
  await prisma.gradingScale.delete({ where: { id } });
  revalidatePath("/dashboard/settings/academic/grading");
  return { success: true };
}

export async function getCurriculumLayoutStats() {
  const tenantId = await requireTenantId();
  try {
    const [totalSubjects, totalClasses, activeTerms, pendingReviews] = await Promise.all([
      prisma.subject.count({ where: { tenantId } }),
      prisma.class.count({ where: { tenantId } }),
      prisma.academicTerm.count({ where: { tenantId, isActiveTerm: true } }),
      prisma.lessonPlan.count({ where: { tenantId, status: "PENDING_REVIEW" } }),
    ]);
    return { totalSubjects, totalClasses, activeTerms, pendingReviews };
  } catch (error) {
    console.error("getCurriculumLayoutStats error:", error);
    return { totalSubjects: 0, totalClasses: 0, activeTerms: 0, pendingReviews: 0 };
  }
}

export async function getTeachingLayoutStats() {
  const tenantId = await requireTenantId();
  try {
    const [year, term] = await Promise.all([
      prisma.academicYear.findFirst({ where: { tenantId, isActiveYear: true }, select: { id: true } }),
      prisma.academicTerm.findFirst({ where: { tenantId, isActiveTerm: true }, select: { id: true } }),
    ]);
    const [teachers, plans, approved, pending, lessons, timetabledTeachers] = await Promise.all([
      prisma.subjectAllocation.findMany({ where: { tenantId, ...(year ? { academicYearId: year.id } : {}) }, distinct: ["staffId"], select: { staffId: true } }),
      prisma.lessonPlan.count({ where: { tenantId } }),
      prisma.lessonPlan.count({ where: { tenantId, status: "APPROVED" } }),
      prisma.lessonPlan.count({ where: { tenantId, status: "PENDING_REVIEW" } }),
      term ? prisma.timetableSlot.count({ where: { tenantId, academicTermId: term.id, staffId: { not: null } } }) : Promise.resolve(0),
      term ? prisma.timetableSlot.findMany({ where: { tenantId, academicTermId: term.id, staffId: { not: null } }, distinct: ["staffId"], select: { staffId: true } }) : Promise.resolve([]),
    ]);
    return {
      totalTeachers: teachers.length,
      plansApprovedPct: plans ? Math.round((approved / plans) * 100) : 0,
      avgWorkload: timetabledTeachers.length ? Math.round(lessons / timetabledTeachers.length) : 0,
      pendingReviews: pending,
    };
  } catch (error) {
    console.error("getTeachingLayoutStats error:", error);
    return { totalTeachers: 0, plansApprovedPct: 0, avgWorkload: 0, pendingReviews: 0 };
  }
}

export async function getAssessmentLayoutStats() {
  try {
    return await getAssessmentStats();
  } catch (error) {
    console.error("getAssessmentLayoutStats error:", error);
    return { cbcAssessments: 0, exceedingExpectations: "0%", activeRubrics: 0, pendingReviews: 0, termName: null };
  }
}

export async function getSchedulingLayoutStats() {
  try {
    return await getSchedulingStats();
  } catch (error) {
    console.error("getSchedulingLayoutStats error:", error);
    return { activeTimetables: 0, upcomingEvents: 0, dailyPeriods: 0, conflicts: 0 };
  }
}

export async function getResourcesLayoutStats() {
  try {
    return await getResourcesStats();
  } catch (error) {
    console.error("getResourcesLayoutStats error:", error);
    return { totalMaterials: 0, totalViews: 0, videoHours: 0, newAdditions: 0 };
  }
}
