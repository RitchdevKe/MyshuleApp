"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { examWhere, registerWhere, studentWhere, type AcademicFilter } from "../_lib/scope";
import { studentClassMap } from "../_lib/classmap";

const isPresent = (s: string) => s === "PRESENT" || s === "LATE";

export async function getOverviewData(f: AcademicFilter = {}) {
  const tenantId = await requireTenantId();
  const sWhere = studentWhere(tenantId, f, false);

  const [allResults, totalStudents, attendanceRecords, classMap] = await Promise.all([
    prisma.examResult.findMany({
      where: { tenantId, numericScore: { not: null }, exam: examWhere(tenantId, f), student: sWhere },
      select: {
        numericScore: true, studentId: true, subjectId: true,
        subject: { select: { name: true } },
        exam: { select: { academicTermId: true, academicTerm: { select: { name: true, startDate: true } } } },
      },
    }),
    prisma.student.count({ where: studentWhere(tenantId, f) }),
    prisma.attendanceRecord.findMany({
      where: { register: registerWhere(tenantId, f), student: sWhere },
      select: { status: true, studentId: true },
    }),
    studentClassMap(tenantId, f),
  ]);

  let presentCount = 0;
  attendanceRecords.forEach(r => { if (isPresent(r.status)) presentCount++; });
  const attendanceRate = attendanceRecords.length > 0 ? (presentCount / attendanceRecords.length) * 100 : 0;

  // Per-class drill-down (real): students, average, pass rate
  const classAgg: Record<string, { name: string; students: Set<string>; total: number; count: number; pass: number }> = {};
  allResults.forEach(r => {
    const c = classMap.get(r.studentId);
    const key = c?.classId ?? "none";
    if (!classAgg[key]) classAgg[key] = { name: c?.className ?? "Unassigned", students: new Set(), total: 0, count: 0, pass: 0 };
    classAgg[key].students.add(r.studentId);
    classAgg[key].total += r.numericScore!;
    classAgg[key].count++;
    if (r.numericScore! >= 50) classAgg[key].pass++;
  });
  const classBreakdown = Object.values(classAgg)
    .map(c => ({ name: c.name, students: c.students.size, average: (c.total / c.count).toFixed(1), passRate: ((c.pass / c.count) * 100).toFixed(1) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (allResults.length === 0) {
    return {
      overallAverage: "0.0", passRate: "0.0", studentsImproved: "0", studentsDeclining: "0",
      outstanding: 0, atRisk: 0, trendData: [], topSubjects: [], totalStudents,
      attendanceRate: attendanceRate.toFixed(1), resultCount: 0, attendanceCount: attendanceRecords.length, classBreakdown,
    };
  }

  let totalScore = 0;
  let passCount = 0;
  const subjectScores: Record<string, { total: number; count: number; name: string }> = {};
  const termScores: Record<string, { total: number; count: number; name: string; startDate: Date }> = {};
  const studentTermAverages: Record<string, Record<string, { total: number; count: number }>> = {};

  allResults.forEach(r => {
    const score = r.numericScore!;
    totalScore += score;
    if (score >= 50) passCount++;
    (subjectScores[r.subjectId] ??= { total: 0, count: 0, name: r.subject.name });
    subjectScores[r.subjectId].total += score;
    subjectScores[r.subjectId].count++;
    const termId = r.exam.academicTermId;
    (termScores[termId] ??= { total: 0, count: 0, name: r.exam.academicTerm.name, startDate: r.exam.academicTerm.startDate });
    termScores[termId].total += score;
    termScores[termId].count++;
    const st = (studentTermAverages[r.studentId] ??= {});
    (st[termId] ??= { total: 0, count: 0 });
    st[termId].total += score;
    st[termId].count++;
  });

  const sortedTermIds = Object.keys(termScores).sort((a, b) => termScores[a].startDate.getTime() - termScores[b].startDate.getTime());
  const trendData = sortedTermIds.map(id => ({ name: termScores[id].name, average: (termScores[id].total / termScores[id].count).toFixed(1) }));
  const topSubjects = Object.values(subjectScores)
    .map(s => ({ name: s.name, average: s.total / s.count }))
    .sort((a, b) => b.average - a.average)
    .slice(0, 3)
    .map(s => ({ ...s, average: s.average.toFixed(1) }));

  const latestId = sortedTermIds[sortedTermIds.length - 1];
  const prevId = sortedTermIds.length > 1 ? sortedTermIds[sortedTermIds.length - 2] : undefined;
  let outstanding = 0, atRisk = 0, improved = 0, declining = 0;
  Object.values(studentTermAverages).forEach(t => {
    const l = t[latestId];
    if (l) {
      const avg = l.total / l.count;
      if (avg >= 80) outstanding++;
      if (avg < 40) atRisk++;
    }
    const p = prevId ? t[prevId] : undefined;
    if (l && p) {
      const la = l.total / l.count, pa = p.total / p.count;
      if (la > pa) improved++; else if (la < pa) declining++;
    }
  });
  const cmp = improved + declining;

  return {
    overallAverage: (totalScore / allResults.length).toFixed(1),
    passRate: ((passCount / allResults.length) * 100).toFixed(1),
    studentsImproved: (cmp ? (improved / cmp) * 100 : 0).toFixed(0),
    studentsDeclining: (cmp ? (declining / cmp) * 100 : 0).toFixed(0),
    outstanding,
    atRisk,
    trendData,
    topSubjects,
    totalStudents,
    attendanceRate: attendanceRate.toFixed(1),
    resultCount: allResults.length,
    attendanceCount: attendanceRecords.length,
    classBreakdown,
  };
}
