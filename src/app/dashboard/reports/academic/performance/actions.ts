"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { studentWhere } from "../_lib/scope";
import { studentClassMap } from "../_lib/classmap";

type Res = { numericScore: number | null; studentId: string; subjectId: string; subject: { name: string } };

export async function getPerformanceData(filters?: { termId?: string; classId?: string }) {
  const tenantId = await requireTenantId();
  const f = { classId: filters?.classId || undefined };

  // Term in focus: the selected one, else the latest term that has results
  const latestWithResults = filters?.termId
    ? null
    : await prisma.exam.findFirst({
        where: { tenantId, examResults: { some: {} } },
        orderBy: { academicTerm: { startDate: "desc" } },
        select: { academicTermId: true },
      });
  const termId = filters?.termId || latestWithResults?.academicTermId;
  const term = termId ? await prisma.academicTerm.findFirst({ where: { id: termId, tenantId }, select: { startDate: true } }) : null;
  const prevTerm = term
    ? await prisma.academicTerm.findFirst({ where: { tenantId, startDate: { lt: term.startDate } }, orderBy: { startDate: "desc" }, select: { id: true } })
    : null;

  const load = (tId: string | undefined) =>
    prisma.examResult.findMany({
      where: { tenantId, numericScore: { not: null }, student: studentWhere(tenantId, f, false), ...(tId ? { exam: { tenantId, academicTermId: tId } } : {}) },
      select: { numericScore: true, studentId: true, subjectId: true, subject: { select: { name: true } } },
    });

  // Without a selected term, show all terms (trend still compares latest vs previous term)
  const [results, current, previous, classMap] = await Promise.all([
    load(filters?.termId),
    termId ? load(termId) : Promise.resolve([] as Res[]),
    prevTerm ? load(prevTerm.id) : Promise.resolve([] as Res[]),
    studentClassMap(tenantId, {}),
  ]);

  const subjAvg = (rows: Res[]) => {
    const m: Record<string, { t: number; n: number }> = {};
    rows.forEach(r => { (m[r.subjectId] ??= { t: 0, n: 0 }); m[r.subjectId].t += r.numericScore!; m[r.subjectId].n++; });
    return m;
  };
  const cur = subjAvg(current), prev = subjAvg(previous);

  const subjectStats: Record<string, { total: number; count: number; name: string }> = {};
  const classStats: Record<string, { total: number; count: number; name: string; subjectScores: Record<string, { total: number; count: number }> }> = {};

  results.forEach(result => {
    const score = result.numericScore!;
    (subjectStats[result.subjectId] ??= { total: 0, count: 0, name: result.subject.name });
    subjectStats[result.subjectId].total += score;
    subjectStats[result.subjectId].count++;

    const c = classMap.get(result.studentId);
    if (!c) return;
    (classStats[c.classId] ??= { total: 0, count: 0, name: c.className, subjectScores: {} });
    classStats[c.classId].total += score;
    classStats[c.classId].count++;
    (classStats[c.classId].subjectScores[result.subjectId] ??= { total: 0, count: 0 });
    classStats[c.classId].subjectScores[result.subjectId].total += score;
    classStats[c.classId].subjectScores[result.subjectId].count++;
  });

  const subjects = Object.entries(subjectStats).map(([id, stat]) => {
    const c = cur[id], p = prev[id];
    const trend = c && p ? Math.round((c.t / c.n - p.t / p.n) * 10) / 10 : 0;
    return {
      name: stat.name,
      avg: Math.round((stat.total / stat.count) * 10) / 10,
      trend,
      status: (c && p ? (trend > 0.5 ? "improving" : trend < -0.5 ? "declining" : "steady") : "steady") as "improving" | "declining" | "steady",
    };
  }).sort((a, b) => b.avg - a.avg);

  const classes = Object.values(classStats).map(stat => {
    let bestSubject = { name: "", avg: -1 };
    let worstSubject = { name: "", avg: 101 };
    Object.entries(stat.subjectScores).forEach(([subId, s]) => {
      const avg = s.total / s.count;
      const subName = subjectStats[subId].name;
      if (avg > bestSubject.avg) bestSubject = { name: subName, avg: Math.round(avg) };
      if (avg < worstSubject.avg) worstSubject = { name: subName, avg: Math.round(avg) };
    });
    return { name: stat.name, avg: Math.round((stat.total / stat.count) * 10) / 10, bestSubject, worstSubject };
  }).sort((a, b) => b.avg - a.avg);

  const topClass = classes.length > 0 ? classes[0] : null;
  const needsInterventionClass = classes.length > 1 ? classes[classes.length - 1] : (classes.length === 1 && classes[0].avg < 60 ? classes[0] : null);

  return { subjects, topClass, needsInterventionClass, resultCount: results.length };
}

export async function getFilterOptions() {
  const tenantId = await requireTenantId();
  const [terms, classes] = await Promise.all([
    prisma.academicTerm.findMany({ where: { tenantId }, orderBy: { startDate: "desc" }, select: { id: true, name: true } }),
    prisma.class.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { terms, classes };
}
