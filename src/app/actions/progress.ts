'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { requireTenantId } from "@/lib/tenant";

/*
 * Promotions: a student is promoted (or repeats) by giving them an enrollment in the
 * next academic year. "Next year" is the first academic year that starts after the
 * active one. Nothing about the current year is changed, so history is kept.
 */

async function years(tenantId: string) {
  const all = await prisma.academicYear.findMany({ where: { tenantId }, orderBy: { startDate: 'asc' } });
  const current = all.find(y => y.isActiveYear) || all[all.length - 1] || null;
  const next = current ? all.find(y => y.startDate > current.startDate) || null : null;
  return { current, next };
}

export async function getStudentProgress() {
  try {
    const tenantId = await requireTenantId();
    const { current, next } = await years(tenantId);
    const [students, classes] = await Promise.all([
      prisma.student.findMany({
        where: { tenantId, status: { in: ['ACTIVE', 'SUSPENDED'] } },
        select: {
          id: true, admissionNumber: true, firstName: true, lastName: true,
          enrollments: {
            where: { academicYearId: { in: [current?.id, next?.id].filter(Boolean) as string[] } },
            select: { academicYearId: true, classId: true, class: { select: { name: true } }, stream: { select: { name: true } } },
          },
          reportCards: {
            select: { averageScore: true, overallGrade: true, exam: { select: { name: true } } },
            orderBy: { exam: { startDate: 'desc' } },
            take: 1,
          },
        },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      prisma.class.findMany({
        where: { tenantId },
        select: { id: true, name: true, streams: { select: { id: true, name: true }, orderBy: { name: 'asc' } } },
        orderBy: { name: 'asc' },
      }),
    ]);

    const data = students.map(s => {
      const now = s.enrollments.find(e => e.academicYearId === current?.id);
      const nxt = next ? s.enrollments.find(e => e.academicYearId === next.id) : undefined;
      const report = s.reportCards[0];
      const status = !nxt ? "Pending" : nxt.classId === now?.classId ? "Repeat" : "Promoted";
      return {
        studentId: s.id,
        admissionNumber: s.admissionNumber,
        name: `${s.firstName} ${s.lastName}`,
        fromClassId: now?.classId || "",
        from: now ? `${now.class.name} ${now.stream.name}` : "Unassigned",
        to: nxt ? `${nxt.class.name} ${nxt.stream.name}` : "",
        status,
        score: typeof report?.averageScore === 'number' ? Math.round(report.averageScore) : null,
        grade: report?.overallGrade || null,
        exam: report?.exam?.name || null,
      };
    });

    return {
      success: true,
      data,
      classes,
      currentYear: current ? { id: current.id, name: current.name } : null,
      nextYear: next ? { id: next.id, name: next.name } : null,
    };
  } catch (error: any) {
    console.error("getStudentProgress error:", error);
    return { success: false, error: "Failed to load progress.", data: [] as any[], classes: [] as any[], currentYear: null, nextYear: null };
  }
}

// Place students in a stream for next year (promotion, or repeating if it is the same class).
export async function promoteStudents(studentIds: string[], streamId: string) {
  try {
    const tenantId = await requireTenantId();
    const { next } = await years(tenantId);
    if (!next) return { success: false, error: "Create next year's academic year first (School Structure → Academic Years)." };
    if (!Array.isArray(studentIds) || studentIds.length === 0) return { success: false, error: "Select at least one student." };
    const stream = await prisma.stream.findFirst({ where: { id: streamId, tenantId }, select: { id: true, classId: true } });
    if (!stream) return { success: false, error: "Select the class and stream to move into." };
    const students = await prisma.student.findMany({
      where: { id: { in: studentIds }, tenantId, status: { in: ['ACTIVE', 'SUSPENDED'] } },
      select: { id: true },
    });
    if (students.length === 0) return { success: false, error: "No eligible students selected." };
    await prisma.$transaction(
      students.map(s => prisma.studentEnrollment.upsert({
        where: { academicYearId_studentId: { academicYearId: next.id, studentId: s.id } },
        update: { classId: stream.classId, streamId: stream.id },
        create: { tenantId, academicYearId: next.id, studentId: s.id, classId: stream.classId, streamId: stream.id },
      })),
    );
    revalidatePath('/dashboard/registration/school-structure/classes');
    return { success: true, count: students.length, year: next.name };
  } catch (error: any) {
    console.error("promoteStudents error:", error);
    return { success: false, error: "Failed to promote students." };
  }
}

// Undo a promotion: remove the student's enrollment for next year.
export async function undoPromotion(studentId: string) {
  try {
    const tenantId = await requireTenantId();
    const { next } = await years(tenantId);
    if (!next) return { success: false, error: "There is no next academic year." };
    const res = await prisma.studentEnrollment.deleteMany({ where: { tenantId, studentId, academicYearId: next.id } });
    if (res.count === 0) return { success: false, error: "This student has not been promoted yet." };
    revalidatePath('/dashboard/registration/school-structure/classes');
    return { success: true };
  } catch (error: any) {
    console.error("undoPromotion error:", error);
    return { success: false, error: "Failed to undo the promotion." };
  }
}
