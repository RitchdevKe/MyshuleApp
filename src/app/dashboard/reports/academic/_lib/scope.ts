import type { Prisma } from "@prisma/client";

/** Global filter from the Academic Reports filter bar (?year=&term=&class=). */
export type AcademicFilter = { yearId?: string; termId?: string; classId?: string };

export async function readFilter(searchParams?: Promise<Record<string, string | string[] | undefined>>): Promise<AcademicFilter> {
  const sp = (await searchParams) ?? {};
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  return { yearId: one(sp.year), termId: one(sp.term), classId: one(sp.class) };
}

/** Students of this school, optionally only those enrolled in the class (in the selected year). */
export function studentWhere(tenantId: string, f: AcademicFilter, activeOnly = true): Prisma.StudentWhereInput {
  return {
    tenantId,
    ...(activeOnly ? { status: "ACTIVE" as const } : {}),
    ...(f.classId
      ? { enrollments: { some: { tenantId, classId: f.classId, ...(f.yearId ? { academicYearId: f.yearId } : {}) } } }
      : {}),
  };
}

/** Exam filter: selected term, else all terms of the selected year. */
export function examWhere(tenantId: string, f: AcademicFilter): Prisma.ExamWhereInput {
  return {
    tenantId,
    ...(f.termId ? { academicTermId: f.termId } : f.yearId ? { academicTerm: { academicYearId: f.yearId } } : {}),
  };
}

export function registerWhere(tenantId: string, f: AcademicFilter): Prisma.AttendanceRegisterWhereInput {
  return {
    tenantId,
    ...(f.termId ? { academicTermId: f.termId } : f.yearId ? { academicTerm: { academicYearId: f.yearId } } : {}),
  };
}
