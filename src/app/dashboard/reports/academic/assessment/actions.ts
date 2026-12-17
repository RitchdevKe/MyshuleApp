"use server";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { studentWhere } from "../_lib/scope";

export async function getAssessmentData(termId?: string, classId?: string) {
  const tenantId = await requireTenantId();
  const students = await prisma.student.findMany({
    where: studentWhere(tenantId, { classId }),
    orderBy: { admissionNumber: "asc" },
    select: {
      admissionNumber: true, firstName: true, lastName: true, gender: true,
      examResults: {
        where: { tenantId, numericScore: { not: null }, ...(termId ? { exam: { tenantId, academicTermId: termId } } : {}) },
        select: { numericScore: true, subject: { select: { name: true } } },
      },
    },
  });

  const allSubjects = new Set<string>();
  students.forEach(s => s.examResults.forEach(r => allSubjects.add(r.subject.name)));
  const subjectsList = Array.from(allSubjects).sort();

  const marksheetData = students
    .filter(s => s.examResults.length > 0)
    .map(s => {
      // average per subject when a student sat several exams in the term
      const per: Record<string, { sum: number; n: number }> = {};
      s.examResults.forEach(r => {
        (per[r.subject.name] ??= { sum: 0, n: 0 });
        per[r.subject.name].sum += r.numericScore!;
        per[r.subject.name].n++;
      });
      const scores = subjectsList.map(sub => (per[sub] ? Math.round((per[sub].sum / per[sub].n) * 10) / 10 : 0));
      const taken = subjectsList.filter(sub => per[sub]);
      const total = taken.reduce((sum, sub) => sum + per[sub].sum / per[sub].n, 0);
      const avg = taken.length ? total / taken.length : 0;
      return {
        admNo: s.admissionNumber,
        name: `${s.firstName} ${s.lastName}`,
        gender: s.gender,
        scores,
        total: Math.round(total * 10) / 10,
        avg: parseFloat(avg.toFixed(1)),
        prevTotal: 0,
      };
    });

  return { subjects: subjectsList, students: marksheetData };
}

export async function getAssessmentFilterOptions() {
  const tenantId = await requireTenantId();
  const [terms, classes] = await Promise.all([
    prisma.academicTerm.findMany({ where: { tenantId }, orderBy: { startDate: "desc" }, select: { id: true, name: true, academicYear: { select: { name: true } } } }),
    prisma.class.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { terms, classes };
}
