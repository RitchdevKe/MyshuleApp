"use server";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { examWhere, studentWhere, type AcademicFilter } from "../_lib/scope";

export async function getTeachersReportData(f: AcademicFilter = {}) {
  const tenantId = await requireTenantId();
  const [allocations, totalStudents, results, enrollments, activeStaffTeaching] = await Promise.all([
    prisma.subjectAllocation.findMany({
      where: {
        tenantId,
        staff: { tenantId, status: "ACTIVE" },
        ...(f.yearId ? { academicYearId: f.yearId } : {}),
        ...(f.classId ? { stream: { classId: f.classId } } : {}),
      },
      select: {
        staffId: true, subjectId: true, streamId: true, academicYearId: true,
        staff: { select: { firstName: true, lastName: true } },
        subject: { select: { name: true } },
        stream: { select: { name: true, class: { select: { name: true } } } },
      },
    }),
    prisma.student.count({ where: studentWhere(tenantId, f) }),
    prisma.examResult.findMany({
      where: { tenantId, numericScore: { not: null }, exam: examWhere(tenantId, f), student: studentWhere(tenantId, f, false) },
      select: { studentId: true, subjectId: true, numericScore: true, exam: { select: { academicTerm: { select: { academicYearId: true } } } } },
    }),
    prisma.studentEnrollment.findMany({
      where: { tenantId, ...(f.yearId ? { academicYearId: f.yearId } : {}) },
      select: { studentId: true, streamId: true, academicYearId: true },
    }),
    prisma.staff.count({ where: { tenantId, status: "ACTIVE", allocations: { some: {} } } }),
  ]);

  // studentId|yearId -> streamId
  const streamOf = new Map(enrollments.map(e => [`${e.studentId}|${e.academicYearId}`, e.streamId]));
  // stream|subject|year -> scores
  const cell: Record<string, { sum: number; n: number }> = {};
  for (const r of results) {
    const y = r.exam.academicTerm.academicYearId;
    const st = streamOf.get(`${r.studentId}|${y}`);
    if (!st) continue;
    const k = `${st}|${r.subjectId}|${y}`;
    (cell[k] ??= { sum: 0, n: 0 });
    cell[k].sum += r.numericScore!;
    cell[k].n++;
  }

  const byTeacher: Record<string, { name: string; subjects: Set<string>; classes: Set<string>; sum: number; n: number }> = {};
  for (const a of allocations) {
    const t = (byTeacher[a.staffId] ??= { name: `${a.staff.firstName} ${a.staff.lastName}`, subjects: new Set(), classes: new Set(), sum: 0, n: 0 });
    t.subjects.add(a.subject.name);
    t.classes.add(`${a.stream.class.name} ${a.stream.name}`);
    const c = cell[`${a.streamId}|${a.subjectId}|${a.academicYearId}`];
    if (c) { t.sum += c.sum; t.n += c.n; }
  }

  const teachers = Object.values(byTeacher)
    .map(t => ({
      name: t.name,
      subject: Array.from(t.subjects).sort().join(", "),
      classes: t.classes.size,
      resultsMarked: t.n,
      avgScore: t.n ? (t.sum / t.n).toFixed(1) : null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const teacherCount = teachers.length;
  return {
    ratio: teacherCount ? (totalStudents / teacherCount).toFixed(1) : null,
    totalStudents,
    teacherCount,
    activeStaffTeaching,
    teachers,
  };
}
