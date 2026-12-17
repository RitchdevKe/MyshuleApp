import prisma from "@/lib/prisma";
import type { AcademicFilter } from "./scope";

/** studentId -> { classId, className } using the selected year's enrollment, else the latest one. */
export async function studentClassMap(tenantId: string, f: AcademicFilter) {
  const enrollments = await prisma.studentEnrollment.findMany({
    where: { tenantId, ...(f.yearId ? { academicYearId: f.yearId } : {}) },
    select: { studentId: true, classId: true, class: { select: { name: true } }, academicYear: { select: { startDate: true } } },
    orderBy: { academicYear: { startDate: "asc" } },
  });
  const map = new Map<string, { classId: string; className: string }>();
  for (const e of enrollments) map.set(e.studentId, { classId: e.classId, className: e.class.name }); // later years overwrite
  return map;
}
