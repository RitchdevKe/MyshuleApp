"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { studentWhere } from "../_lib/scope";

export type Option = { id: string; name: string };

export async function getClasses(): Promise<Option[]> {
  const tenantId = await requireTenantId();
  return prisma.class.findMany({ where: { tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

export async function getTerms(): Promise<Option[]> {
  const tenantId = await requireTenantId();
  const terms = await prisma.academicTerm.findMany({
    where: { tenantId },
    select: { id: true, name: true, academicYear: { select: { name: true } } },
    orderBy: { startDate: "desc" },
  });
  return terms.map(t => ({ id: t.id, name: `${t.name} (${t.academicYear.name})` }));
}

/** Broadsheet: students of the class with results in the term; one score per subject (mean of that term's exams). */
export async function getStudentsReport(classId?: string, termId?: string) {
  const tenantId = await requireTenantId();
  const students = await prisma.student.findMany({
    where: studentWhere(tenantId, { classId: classId || undefined }),
    orderBy: { admissionNumber: "asc" },
    select: {
      admissionNumber: true, firstName: true, lastName: true, gender: true,
      examResults: {
        where: { tenantId, numericScore: { not: null }, ...(termId ? { exam: { tenantId, academicTermId: termId } } : {}) },
        select: { numericScore: true, subject: { select: { name: true } } },
      },
    },
  });

  const subjectSet = new Set<string>();
  students.forEach(s => s.examResults.forEach(r => subjectSet.add(r.subject.name)));
  const subjects = Array.from(subjectSet).sort();

  const data = students
    .filter(s => s.examResults.length > 0)
    .map(student => {
      const per: Record<string, { sum: number; n: number }> = {};
      student.examResults.forEach(r => {
        (per[r.subject.name] ??= { sum: 0, n: 0 });
        per[r.subject.name].sum += r.numericScore!;
        per[r.subject.name].n++;
      });
      return {
        admNo: student.admissionNumber,
        name: `${student.firstName} ${student.lastName}`,
        gender: student.gender === "MALE" ? "M" : student.gender === "FEMALE" ? "F" : "-",
        scores: subjects.map(sub => (per[sub] ? Math.round((per[sub].sum / per[sub].n) * 10) / 10 : 0)),
      };
    });

  return { data, subjects };
}
