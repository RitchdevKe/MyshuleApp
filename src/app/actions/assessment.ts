"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";

type Result = { success: boolean; error?: string; id?: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BASE = "/dashboard/academics/assessment";
const PATHS = {
  overview: BASE,
  cbc: `${BASE}/cbc`,
  continuous: `${BASE}/continuous`,
  competencies: `${BASE}/competencies`,
  rubrics: `${BASE}/rubrics`,
};
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const isUniqueError = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";

/** CBC achievement levels, highest first. Stored as 1-4 on CbcAssessment.level. */
const CBC_LEVELS: Record<number, string> = { 4: "Exceeding Expectation", 3: "Meeting Expectation", 2: "Approaching Expectation", 1: "Below Expectation" };

async function activeYearId(tenantId: string) {
  const y = await prisma.academicYear.findFirst({ where: { tenantId, isActiveYear: true }, select: { id: true } });
  return y?.id || null;
}
async function activeTerm(tenantId: string) {
  return prisma.academicTerm.findFirst({ where: { tenantId, isActiveTerm: true }, select: { id: true, name: true } });
}
async function subjectOptions(tenantId: string) {
  return prisma.subject.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } });
}
async function checkSubject(tenantId: string, subjectId: string | null | undefined) {
  if (!subjectId) return { id: null as string | null };
  const s = await prisma.subject.findFirst({ where: { id: subjectId, tenantId }, select: { id: true } });
  return s ? { id: s.id } : { error: "That subject no longer exists." };
}

// ─── Competencies ───────────────────────────────────────────────────────────

export async function getCompetenciesData() {
  const tenantId = await requireTenantId();
  const [competencies, subjects, classes] = await Promise.all([
    prisma.competency.findMany({ where: { tenantId }, orderBy: [{ code: "asc" }], include: { subject: { select: { name: true } } } }),
    subjectOptions(tenantId),
    prisma.class.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { name: true } }),
  ]);
  return {
    competencies: competencies.map((c) => ({
      id: c.id, code: c.code, name: c.name, description: c.description || "", gradeLevel: c.gradeLevel,
      subjectId: c.subjectId, subject: c.subject?.name || "", status: c.status,
    })),
    subjects,
    gradeLevels: ["All Grades", ...Array.from(new Set(classes.map((c) => c.name)))],
  };
}

type CompetencyInput = { code: string; name: string; description?: string; gradeLevel: string; subjectId?: string | null; status: string };

export async function saveCompetency(id: string | null, input: CompetencyInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const code = text(input.code, 30).toUpperCase();
    const name = text(input.name, 200);
    const gradeLevel = text(input.gradeLevel, 60);
    if (!code) return { success: false, error: "Enter a code, e.g. COMP-01." };
    if (!name) return { success: false, error: "Enter the competency name." };
    if (!gradeLevel) return { success: false, error: "Choose the grade level." };
    const sub = await checkSubject(tenantId, input.subjectId);
    if ("error" in sub) return { success: false, error: sub.error };
    const data = {
      code, name, gradeLevel,
      description: text(input.description, 2000) || null,
      subjectId: sub.id,
      status: input.status === "DRAFT" ? "DRAFT" : "ACTIVE",
    };
    if (id) {
      const res = await prisma.competency.updateMany({ where: { id, tenantId }, data });
      if (res.count === 0) return { success: false, error: "Competency not found." };
    } else {
      const c = await prisma.competency.create({ data: { tenantId, ...data } });
      id = c.id;
    }
    revalidatePath(PATHS.competencies);
    return { success: true, id };
  } catch (error) {
    if (isUniqueError(error)) return { success: false, error: "Another competency already uses that code." };
    console.error("saveCompetency error:", error);
    return { success: false, error: "Failed to save the competency." };
  }
}

export async function deleteCompetency(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.competency.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Competency not found." };
    revalidatePath(PATHS.competencies);
    return { success: true };
  } catch (error) {
    console.error("deleteCompetency error:", error);
    return { success: false, error: "Failed to delete the competency." };
  }
}

// ─── Rubrics ────────────────────────────────────────────────────────────────

type Level = { label: string; score: number };
const asCriteria = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
const asLevels = (v: unknown): Level[] =>
  Array.isArray(v) ? v.map((x) => ({ label: String((x as Level)?.label ?? ""), score: Number((x as Level)?.score ?? 0) })) : [];

export async function getRubricsData() {
  const tenantId = await requireTenantId();
  const [rubrics, subjects] = await Promise.all([
    prisma.rubric.findMany({ where: { tenantId }, orderBy: { name: "asc" }, include: { subject: { select: { name: true } } } }),
    subjectOptions(tenantId),
  ]);
  return {
    rubrics: rubrics.map((r) => ({
      id: r.id, name: r.name, type: r.type, strand: r.strand || "", subjectId: r.subjectId, subject: r.subject?.name || "",
      criteria: asCriteria(r.criteria), levels: asLevels(r.levels), status: r.status,
    })),
    subjects,
  };
}

type RubricInput = { name: string; type: string; strand?: string; subjectId?: string | null; criteria: string[]; levels: Level[]; status: string };

export async function saveRubric(id: string | null, input: RubricInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const name = text(input.name, 200);
    if (!name) return { success: false, error: "Enter the rubric name." };
    const criteria = (input.criteria || []).map((c) => text(c, 300)).filter(Boolean);
    if (criteria.length === 0) return { success: false, error: "Add at least one criterion." };
    if (new Set(criteria.map((c) => c.toLowerCase())).size !== criteria.length) return { success: false, error: "Each criterion must be different." };
    const levels = (input.levels || []).map((l) => ({ label: text(l.label, 80), score: Number(l.score) })).filter((l) => l.label);
    if (levels.length < 2) return { success: false, error: "Add at least two performance levels." };
    if (levels.some((l) => !Number.isFinite(l.score) || l.score < 0 || l.score > 100)) return { success: false, error: "Level scores must be numbers from 0 to 100." };
    if (new Set(levels.map((l) => l.score)).size !== levels.length) return { success: false, error: "Each level needs a different score." };
    levels.sort((a, b) => b.score - a.score);
    const sub = await checkSubject(tenantId, input.subjectId);
    if ("error" in sub) return { success: false, error: sub.error };
    const data = {
      name, criteria, levels,
      type: input.type === "Custom" ? "Custom" : "Standard",
      strand: text(input.strand, 200) || null,
      subjectId: sub.id,
      status: input.status === "DRAFT" ? "DRAFT" : "ACTIVE",
    };
    if (id) {
      const res = await prisma.rubric.updateMany({ where: { id, tenantId }, data });
      if (res.count === 0) return { success: false, error: "Rubric not found." };
    } else {
      const r = await prisma.rubric.create({ data: { tenantId, ...data } });
      id = r.id;
    }
    revalidatePath(PATHS.rubrics);
    return { success: true, id };
  } catch (error) {
    if (isUniqueError(error)) return { success: false, error: "Another rubric already has that name." };
    console.error("saveRubric error:", error);
    return { success: false, error: "Failed to save the rubric." };
  }
}

export async function deleteRubric(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.rubric.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Rubric not found." };
    revalidatePath(PATHS.rubrics);
    return { success: true };
  } catch (error) {
    console.error("deleteRubric error:", error);
    return { success: false, error: "Failed to delete the rubric." };
  }
}

// ─── Continuous assessment (exams, CATs, quizzes) ───────────────────────────

export async function getContinuousData() {
  const tenantId = await requireTenantId();
  const [exams, averages, terms, classes, subjects, term] = await Promise.all([
    prisma.exam.findMany({
      where: { tenantId },
      orderBy: { startDate: "desc" },
      include: { academicTerm: { select: { name: true, startDate: true, endDate: true } }, _count: { select: { examResults: true, reportCards: true } } },
    }),
    prisma.examResult.groupBy({ by: ["examId"], where: { tenantId, numericScore: { not: null } }, _avg: { numericScore: true } }),
    prisma.academicTerm.findMany({ where: { tenantId }, orderBy: { startDate: "asc" }, select: { id: true, name: true, startDate: true, endDate: true, isActiveTerm: true, academicYear: { select: { name: true } } } }),
    prisma.class.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true, streams: { select: { id: true, name: true }, orderBy: { name: "asc" } } } }),
    subjectOptions(tenantId),
    activeTerm(tenantId),
  ]);
  const avgBy = new Map(averages.map((a) => [a.examId, a._avg.numericScore]));
  const classBy = new Map(classes.map((c) => [c.id, c.name]));
  const subjectBy = new Map(subjects.map((s) => [s.id, s.name]));
  return {
    exams: exams.map((e) => ({
      id: e.id, name: e.name, category: e.category, status: e.status,
      academicTermId: e.academicTermId, term: e.academicTerm.name,
      startDate: day(e.startDate), endDate: day(e.endDate),
      classId: e.classId, className: e.classId ? classBy.get(e.classId) || "" : "",
      subjectId: e.subjectId, subject: e.subjectId ? subjectBy.get(e.subjectId) || "" : "",
      results: e._count.examResults, reportCards: e._count.reportCards,
      avgScore: avgBy.get(e.id) ?? null,
    })),
    terms: terms.map((t) => ({ id: t.id, name: `${t.name} ${t.academicYear?.name ?? ""}`.trim(), startDate: day(t.startDate), endDate: day(t.endDate), active: t.isActiveTerm })),
    classes: classes.map((c) => ({ id: c.id, name: c.name })),
    streams: classes.flatMap((c) => c.streams.map((st) => ({ id: st.id, classId: c.id, name: `${c.name} ${st.name}` }))),
    subjects,
    activeTermId: term?.id || null,
  };
}

/** Class list for one exam + stream + subject, with any marks already entered. Marks are percentages (0-100). */
export async function getExamMarksheet(examId: string, streamId: string, subjectId: string) {
  const tenantId = await requireTenantId();
  const exam = await prisma.exam.findFirst({ where: { id: examId, tenantId }, select: { id: true, classId: true, subjectId: true, status: true, academicTerm: { select: { academicYearId: true } } } });
  if (!exam) return { success: false as const, error: "Exam not found." };
  const stream = await prisma.stream.findFirst({ where: { id: streamId, class: { tenantId } }, select: { id: true, classId: true } });
  if (!stream) return { success: false as const, error: "Choose a class stream." };
  if (exam.classId && stream.classId !== exam.classId) return { success: false as const, error: "That stream is not in the class this exam is for." };
  const subject = await prisma.subject.findFirst({ where: { id: subjectId, tenantId }, select: { id: true } });
  if (!subject) return { success: false as const, error: "Choose a subject." };
  if (exam.subjectId && exam.subjectId !== subject.id) return { success: false as const, error: "This exam is for a different subject." };
  const [enrollments, results] = await Promise.all([
    prisma.studentEnrollment.findMany({
      where: { tenantId, streamId: stream.id, academicYearId: exam.academicTerm.academicYearId, student: { status: "ACTIVE" } },
      select: { student: { select: { id: true, firstName: true, lastName: true, admissionNumber: true } } },
      orderBy: [{ student: { firstName: "asc" } }, { student: { lastName: "asc" } }],
    }),
    prisma.examResult.findMany({ where: { tenantId, examId: exam.id, subjectId: subject.id }, select: { studentId: true, numericScore: true, teacherRemarks: true, gradeRange: { select: { gradeLabel: true } } } }),
  ]);
  const by = new Map(results.map((r) => [r.studentId, r]));
  return {
    success: true as const,
    locked: exam.status === "Published",
    rows: enrollments.map(({ student: st }) => ({
      studentId: st.id, admissionNumber: st.admissionNumber, name: `${st.firstName} ${st.lastName}`,
      score: by.get(st.id)?.numericScore ?? null, remarks: by.get(st.id)?.teacherRemarks || "", grade: by.get(st.id)?.gradeRange?.gradeLabel || "",
    })),
  };
}

/** Saves marks for one exam + subject. A blank score removes that learner's mark. */
export async function saveExamMarks(examId: string, subjectId: string, rows: { studentId: string; score: number | string | null; remarks?: string }[]): Promise<Result & { count?: number }> {
  try {
    const tenantId = await requireTenantId();
    const exam = await prisma.exam.findFirst({ where: { id: examId, tenantId }, select: { id: true, name: true, status: true, subjectId: true } });
    if (!exam) return { success: false, error: "Exam not found." };
    if (exam.status === "Published") return { success: false, error: `${exam.name} results are published. Set its status back to Marking to change marks.` };
    if (exam.subjectId && exam.subjectId !== subjectId) return { success: false, error: "This exam is for a different subject." };
    const subject = await prisma.subject.findFirst({ where: { id: subjectId, tenantId }, select: { id: true } });
    if (!subject) return { success: false, error: "Choose a subject." };
    const clean: { studentId: string; score: number | null; remarks: string | null }[] = [];
    for (const r of rows || []) {
      const blank = r.score === null || r.score === undefined || String(r.score).trim() === "";
      const score = blank ? null : Number(r.score);
      if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) return { success: false, error: "Marks must be between 0 and 100." };
      clean.push({ studentId: String(r.studentId), score, remarks: text(r.remarks, 500) || null });
    }
    const ids = clean.map((r) => r.studentId);
    const found = await prisma.student.count({ where: { tenantId, id: { in: ids } } });
    if (found !== new Set(ids).size) return { success: false, error: "Some learners on this list no longer exist. Reload and try again." };
    // Grade from the school's percentage scale, when one is set up.
    const scale = await prisma.gradingScale.findFirst({ where: { tenantId, scaleType: "NUMERIC_PERCENTAGE" }, select: { ranges: { select: { id: true, minScore: true, maxScore: true } } } });
    const gradeFor = (score: number) => scale?.ranges.find((g) => score >= g.minScore && score <= g.maxScore)?.id ?? null;
    await prisma.$transaction(async (tx) => {
      for (const r of clean) {
        const key = { examId_studentId_subjectId: { examId: exam.id, studentId: r.studentId, subjectId: subject.id } };
        if (r.score === null) {
          await tx.examResult.deleteMany({ where: { tenantId, examId: exam.id, studentId: r.studentId, subjectId: subject.id } });
        } else {
          const data = { numericScore: r.score, teacherRemarks: r.remarks, gradeId: gradeFor(r.score) };
          await tx.examResult.upsert({ where: key, update: data, create: { tenantId, examId: exam.id, studentId: r.studentId, subjectId: subject.id, ...data } });
        }
      }
    }, { maxWait: 15000, timeout: 30000 });
    revalidatePath(PATHS.continuous);
    revalidatePath(PATHS.overview);
    return { success: true, count: clean.filter((r) => r.score !== null).length };
  } catch (error) {
    console.error("saveExamMarks error:", error);
    return { success: false, error: "Failed to save the marks." };
  }
}

// ─── CBC assessment records ─────────────────────────────────────────────────

export async function getCbcData() {
  const tenantId = await requireTenantId();
  const [yearId, term] = await Promise.all([activeYearId(tenantId), activeTerm(tenantId)]);
  const [records, enrollments, subjects, terms] = await Promise.all([
    prisma.cbcAssessment.findMany({
      where: { tenantId },
      orderBy: [{ assessedOn: "desc" }, { createdAt: "desc" }],
      take: 1000,
      include: {
        student: { select: { firstName: true, lastName: true, admissionNumber: true } },
        subject: { select: { name: true } },
        academicTerm: { select: { name: true } },
      },
    }),
    prisma.studentEnrollment.findMany({
      where: { tenantId, ...(yearId ? { academicYearId: yearId } : {}), student: { status: "ACTIVE" } },
      select: { streamId: true, stream: { select: { name: true, class: { select: { name: true } } } }, student: { select: { id: true, firstName: true, lastName: true, admissionNumber: true } } },
      orderBy: [{ student: { firstName: "asc" } }, { student: { lastName: "asc" } }],
    }),
    subjectOptions(tenantId),
    prisma.academicTerm.findMany({ where: { tenantId }, orderBy: { startDate: "asc" }, select: { id: true, name: true, academicYear: { select: { name: true } } } }),
  ]);
  const streamOf = new Map(enrollments.map((e) => [e.student.id, { id: e.streamId, name: `${e.stream.class.name} ${e.stream.name}` }]));
  return {
    records: records.map((r) => ({
      id: r.id, studentId: r.studentId,
      student: `${r.student.firstName} ${r.student.lastName}`, admissionNumber: r.student.admissionNumber,
      streamId: streamOf.get(r.studentId)?.id || "", stream: streamOf.get(r.studentId)?.name || "",
      subjectId: r.subjectId, subject: r.subject.name,
      academicTermId: r.academicTermId, term: r.academicTerm?.name || "",
      strand: r.strand, subStrand: r.subStrand || "", indicator: r.indicator || "",
      level: r.level, remarks: r.remarks || "", assessedOn: day(r.assessedOn),
    })),
    students: enrollments.map((e) => ({ id: e.student.id, name: `${e.student.firstName} ${e.student.lastName}`, admissionNumber: e.student.admissionNumber, streamId: e.streamId })),
    streams: Array.from(new Map(enrollments.map((e) => [e.streamId, { id: e.streamId, name: `${e.stream.class.name} ${e.stream.name}` }])).values()).sort((a, b) => a.name.localeCompare(b.name)),
    subjects,
    terms: terms.map((t) => ({ id: t.id, name: `${t.name} ${t.academicYear?.name ?? ""}`.trim() })),
    activeTermId: term?.id || null,
    levels: CBC_LEVELS,
  };
}

type CbcInput = { studentId: string; subjectId: string; academicTermId?: string | null; strand: string; subStrand?: string; indicator?: string; level: number; remarks?: string; assessedOn: string };

export async function saveCbcAssessment(id: string | null, input: CbcInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const strand = text(input.strand, 200);
    if (!strand) return { success: false, error: "Enter the strand." };
    const level = Number(input.level);
    if (!CBC_LEVELS[level]) return { success: false, error: "Choose an achievement level." };
    if (!DATE_RE.test(input.assessedOn || "")) return { success: false, error: "Choose the assessment date." };
    const assessedOn = new Date(`${input.assessedOn}T00:00:00`);
    if (assessedOn > new Date()) return { success: false, error: "The assessment date cannot be in the future." };
    const [student, subject, term] = await Promise.all([
      prisma.student.findFirst({ where: { id: input.studentId, tenantId }, select: { id: true } }),
      prisma.subject.findFirst({ where: { id: input.subjectId, tenantId }, select: { id: true } }),
      input.academicTermId ? prisma.academicTerm.findFirst({ where: { id: input.academicTermId, tenantId }, select: { id: true } }) : Promise.resolve(null),
    ]);
    if (!student) return { success: false, error: "Choose the learner." };
    if (!subject) return { success: false, error: "Choose the learning area." };
    if (input.academicTermId && !term) return { success: false, error: "That term no longer exists." };
    const data = {
      studentId: student.id, subjectId: subject.id, academicTermId: term?.id || null,
      strand, level, assessedOn,
      subStrand: text(input.subStrand, 200) || null,
      indicator: text(input.indicator, 500) || null,
      remarks: text(input.remarks, 1000) || null,
    };
    if (id) {
      const res = await prisma.cbcAssessment.updateMany({ where: { id, tenantId }, data });
      if (res.count === 0) return { success: false, error: "Record not found." };
    } else {
      const session = await getSession();
      const r = await prisma.cbcAssessment.create({ data: { tenantId, ...data, createdById: session?.userId || null } });
      id = r.id;
    }
    revalidatePath(PATHS.cbc);
    revalidatePath(PATHS.overview);
    return { success: true, id };
  } catch (error) {
    console.error("saveCbcAssessment error:", error);
    return { success: false, error: "Failed to save the assessment." };
  }
}

export async function deleteCbcAssessment(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.cbcAssessment.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Record not found." };
    revalidatePath(PATHS.cbc);
    revalidatePath(PATHS.overview);
    return { success: true };
  } catch (error) {
    console.error("deleteCbcAssessment error:", error);
    return { success: false, error: "Failed to delete the assessment." };
  }
}

// ─── Overview + header stats ────────────────────────────────────────────────

/** Exams whose dates have passed but whose results are not yet published. */
function pendingWhere(tenantId: string, today: Date) {
  return { tenantId, endDate: { lt: today }, status: { not: "Published" } };
}

export async function getAssessmentStats() {
  const tenantId = await requireTenantId();
  const term = await activeTerm(tenantId);
  const today = new Date(`${day(new Date())}T00:00:00`);
  const cbcWhere = { tenantId, ...(term ? { academicTermId: term.id } : {}) };
  const [cbcTotal, cbcExceeding, activeRubrics, pending] = await Promise.all([
    prisma.cbcAssessment.count({ where: cbcWhere }),
    prisma.cbcAssessment.count({ where: { ...cbcWhere, level: 4 } }),
    prisma.rubric.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.exam.count({ where: pendingWhere(tenantId, today) }),
  ]);
  return {
    cbcAssessments: cbcTotal,
    exceedingExpectations: cbcTotal ? `${Math.round((cbcExceeding / cbcTotal) * 100)}%` : "0%",
    activeRubrics,
    pendingReviews: pending,
    termName: term?.name || null,
  };
}

export async function getAssessmentOverview() {
  const tenantId = await requireTenantId();
  const term = await activeTerm(tenantId);
  const today = new Date(`${day(new Date())}T00:00:00`);
  const [upcoming, pending, levelCounts, recent, competencies, rubrics, classes, subjects] = await Promise.all([
    prisma.exam.findMany({ where: { tenantId, endDate: { gte: today } }, orderBy: { startDate: "asc" }, take: 6, include: { _count: { select: { examResults: true } } } }),
    prisma.exam.findMany({ where: pendingWhere(tenantId, today), orderBy: { endDate: "desc" }, take: 6, include: { _count: { select: { examResults: true } } } }),
    prisma.cbcAssessment.groupBy({ by: ["level"], where: { tenantId, ...(term ? { academicTermId: term.id } : {}) }, _count: { _all: true } }),
    prisma.cbcAssessment.findMany({
      where: { tenantId }, orderBy: [{ assessedOn: "desc" }, { createdAt: "desc" }], take: 6,
      include: { student: { select: { firstName: true, lastName: true } }, subject: { select: { name: true } } },
    }),
    prisma.competency.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.rubric.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.class.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    prisma.subject.findMany({ where: { tenantId }, select: { id: true, name: true } }),
  ]);
  const classBy = new Map(classes.map((c) => [c.id, c.name]));
  const subjectBy = new Map(subjects.map((s) => [s.id, s.name]));
  const exam = (e: (typeof upcoming)[number]) => ({
    id: e.id, name: e.name, category: e.category, status: e.status,
    startDate: day(e.startDate), endDate: day(e.endDate), results: e._count.examResults,
    context: [e.classId ? classBy.get(e.classId) : "", e.subjectId ? subjectBy.get(e.subjectId) : ""].filter(Boolean).join(" · "),
  });
  return {
    termName: term?.name || null,
    today: day(today),
    upcoming: upcoming.map(exam),
    pending: pending.map(exam),
    distribution: [4, 3, 2, 1].map((lv) => ({ level: lv, label: CBC_LEVELS[lv], count: levelCounts.find((c) => c.level === lv)?._count._all || 0 })),
    recent: recent.map((r) => ({ id: r.id, student: `${r.student.firstName} ${r.student.lastName}`, subject: r.subject.name, strand: r.strand, level: r.level, assessedOn: day(r.assessedOn) })),
    competencies,
    rubrics,
  };
}

/** CSV rows for the header's Export button: every exam with its marks summary. */
export async function exportAssessmentReport() {
  const data = await getContinuousData();
  return data.exams.map((e) => ({
    name: e.name, category: e.category, term: e.term, className: e.className || "All classes", subject: e.subject || "All subjects",
    startDate: e.startDate, endDate: e.endDate, status: e.status, results: e.results,
    avgScore: e.avgScore === null ? "" : e.avgScore.toFixed(1),
  }));
}
