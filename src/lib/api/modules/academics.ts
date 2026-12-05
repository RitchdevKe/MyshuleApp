import prisma from "@/lib/prisma";
import {
  ApiContext,
  ApiQueryParams,
  findStudentsByQuery,
  formatClassLabel,
  getActiveAcademicPeriod,
  parsePositiveInt,
  strParam,
  studentLevelWhere,
} from "../context";

export async function getSubjectsList(ctx: ApiContext, _params: ApiQueryParams) {
  const subjects = await prisma.subject.findMany({
    where: { tenantId: ctx.tenantId },
    include: {
      _count: { select: { allocations: true } },
    },
    orderBy: { name: "asc" },
  });

  return {
    totalSubjects: subjects.length,
    subjects: subjects.map((s) => ({
      name: s.name,
      code: s.code,
      isCoreSubject: s.isCoreSubject,
      allocatedStreams: s._count.allocations,
    })),
  };
}

export async function getExamsList(ctx: ApiContext, _params: ApiQueryParams) {
  const { activeTerm } = await getActiveAcademicPeriod(ctx.tenantId);
  const exams = await prisma.exam.findMany({
    where: { tenantId: ctx.tenantId },
    include: {
      academicTerm: { select: { name: true, isActiveTerm: true } },
      _count: { select: { examResults: true, reportCards: true } },
    },
    orderBy: { startDate: "desc" },
    take: 20,
  });

  return {
    activeTerm: activeTerm?.name || null,
    exams: exams.map((e) => ({
      name: e.name,
      term: e.academicTerm.name,
      isActiveTerm: e.academicTerm.isActiveTerm,
      startDate: e.startDate.toISOString().split("T")[0],
      endDate: e.endDate.toISOString().split("T")[0],
      resultsCount: e._count.examResults,
      reportCardsCount: e._count.reportCards,
    })),
  };
}

export async function getAcademicResults(ctx: ApiContext, params: ApiQueryParams) {
  const studentQuery = strParam(params, "student");
  const className = strParam(params, "class") || strParam(params, "className");
  const subjectQuery = strParam(params, "subject");
  const examQuery = strParam(params, "exam");
  const limit = parsePositiveInt(params.limit, 40, 150);

  if (studentQuery) {
    const students = await findStudentsByQuery(ctx.tenantId, studentQuery, ctx.level, 3);
    if (students.length === 0) {
      return { matches: [], message: `No student found matching "${studentQuery}".` };
    }

    const matches = await Promise.all(
      students.map(async (s) => {
        const [results, reportCards] = await Promise.all([
          prisma.examResult.findMany({
            where: {
              tenantId: ctx.tenantId,
              studentId: s.id,
              ...(subjectQuery ? { subject: { name: { contains: subjectQuery, mode: "insensitive" } } } : {}),
              ...(examQuery ? { exam: { name: { contains: examQuery, mode: "insensitive" } } } : {}),
            },
            include: {
              exam: { select: { name: true, startDate: true } },
              subject: { select: { name: true, code: true } },
              gradeRange: { select: { gradeLabel: true } },
            },
            orderBy: { exam: { startDate: "desc" } },
            take: 30,
          }),
          prisma.reportCard.findMany({
            where: { tenantId: ctx.tenantId, studentId: s.id },
            include: { exam: { select: { name: true } } },
            orderBy: { exam: { startDate: "desc" } },
            take: 5,
          }),
        ]);

        const validNumeric = results.filter((r) => r.numericScore !== null).map((r) => r.numericScore as number);
        const avg =
          validNumeric.length > 0
            ? Math.round((validNumeric.reduce((a, b) => a + b, 0) / validNumeric.length) * 10) / 10
            : null;

        return {
          studentName: `${s.firstName} ${s.lastName}`,
          admissionNumber: s.admissionNumber,
          class: formatClassLabel(s.enrollments[0]),
          averageScore: avg,
          reportCards: reportCards.map((rc) => ({
            exam: rc.exam.name,
            totalScore: rc.totalScore,
            averageScore: rc.averageScore,
            overallGrade: rc.overallGrade,
            classTeacherRemarks: rc.classTeacherRemarks,
          })),
          subjectResults: results.map((r) => ({
            exam: r.exam.name,
            subject: r.subject.name,
            score: r.numericScore,
            rubricScore: r.rubricScore,
            grade: r.gradeRange?.gradeLabel || null,
            remarks: r.teacherRemarks,
          })),
        };
      })
    );

    return { matches };
  }

  const results = await prisma.examResult.findMany({
    where: {
      tenantId: ctx.tenantId,
      ...(subjectQuery ? { subject: { name: { contains: subjectQuery, mode: "insensitive" } } } : {}),
      ...(examQuery ? { exam: { name: { contains: examQuery, mode: "insensitive" } } } : {}),
      student: {
        ...studentLevelWhere(ctx.level),
        ...(className
          ? { enrollments: { some: { class: { name: { contains: className, mode: "insensitive" } } } } }
          : {}),
      },
    },
    include: {
      student: {
        select: {
          firstName: true,
          lastName: true,
          admissionNumber: true,
          enrollments: { include: { class: { select: { name: true } } }, take: 1 },
        },
      },
      subject: { select: { name: true } },
      exam: { select: { name: true, startDate: true } },
      gradeRange: { select: { gradeLabel: true } },
    },
    orderBy: [{ exam: { startDate: "desc" } }, { numericScore: "desc" }],
    take: limit,
  });

  const subjectBuckets: Record<string, { sum: number; count: number }> = {};
  for (const r of results) {
    if (r.numericScore !== null) {
      const sub = r.subject.name;
      if (!subjectBuckets[sub]) subjectBuckets[sub] = { sum: 0, count: 0 };
      subjectBuckets[sub].sum += r.numericScore;
      subjectBuckets[sub].count++;
    }
  }

  const subjectAverages = Object.entries(subjectBuckets).map(([subject, v]) => ({
    subject,
    averageScore: Math.round((v.sum / v.count) * 10) / 10,
    entries: v.count,
  }));

  return {
    level: ctx.level,
    resultsCount: results.length,
    subjectAverages,
    topResults: results.slice(0, 15).map((r) => ({
      studentName: `${r.student.firstName} ${r.student.lastName}`,
      admissionNumber: r.student.admissionNumber,
      class: r.student.enrollments[0]?.class?.name || "Unassigned",
      exam: r.exam.name,
      subject: r.subject.name,
      score: r.numericScore,
      grade: r.gradeRange?.gradeLabel || null,
    })),
  };
}
