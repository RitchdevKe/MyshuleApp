import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  ApiContext,
  ApiQueryParams,
  endOfDay,
  findStudentsByQuery,
  formatClassLabel,
  parsePositiveInt,
  startOfDay,
  strParam,
  studentLevelWhere,
  withShortCache,
} from "../context";

export async function getDailyAttendance(ctx: ApiContext, params: ApiQueryParams) {
  const dateParam = strParam(params, "date");
  const className = strParam(params, "class") || strParam(params, "className");
  const streamName = strParam(params, "stream") || strParam(params, "streamName");

  const dayStart = startOfDay(dateParam);
  const dayEnd = endOfDay(dateParam);
  const cacheKey = `att:daily:${ctx.tenantId}:${ctx.level}:${dayStart.toISOString().slice(0, 10)}:${className || ""}:${streamName || ""}`;

  return withShortCache(cacheKey, 20_000, async () => {
    const classWhere: Prisma.ClassWhereInput = {
      ...(ctx.level !== "ALL" ? { branch: { levelTypes: { has: ctx.level } } } : {}),
      ...(className ? { name: { contains: className, mode: "insensitive" } } : {}),
    };

    const streamWhere: Prisma.StreamWhereInput = {
      ...(ctx.level !== "ALL" || className ? { class: classWhere } : {}),
      ...(streamName ? { name: { contains: streamName, mode: "insensitive" } } : {}),
    };

    const [totalEnrolledStudents, registers, latestRegister] = await Promise.all([
      prisma.student.count({
        where: {
          tenantId: ctx.tenantId,
          status: "ACTIVE",
          ...studentLevelWhere(ctx.level),
          ...(className || streamName
            ? {
                enrollments: {
                  some: {
                    ...(className ? { class: { name: { contains: className, mode: "insensitive" } } } : {}),
                    ...(streamName ? { stream: { name: { contains: streamName, mode: "insensitive" } } } : {}),
                  },
                },
              }
            : {}),
        },
      }),
      prisma.attendanceRegister.findMany({
        where: {
          tenantId: ctx.tenantId,
          date: { gte: dayStart, lte: dayEnd },
          ...(ctx.level !== "ALL" || className || streamName ? { stream: streamWhere } : {}),
        },
        include: {
          stream: {
            include: {
              class: { select: { name: true } },
            },
          },
          records: {
            include: {
              student: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  admissionNumber: true,
                },
              },
            },
          },
        },
      }),
      prisma.attendanceRegister.findFirst({
        where: { tenantId: ctx.tenantId },
        orderBy: { date: "desc" },
        select: { date: true },
      }),
    ]);

    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;
    const byClass: Record<string, { present: number; absent: number; late: number; excused: number; total: number }> = {};
    const absentees: Array<{
      name: string;
      admissionNumber: string;
      classStream: string;
      status: string;
      remarks: string | null;
    }> = [];

    for (const reg of registers) {
      const label = `${reg.stream.class.name} ${reg.stream.name}`;
      if (!byClass[label]) {
        byClass[label] = { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
      }
      for (const rec of reg.records) {
        byClass[label].total++;
        if (rec.status === "PRESENT") {
          present++;
          byClass[label].present++;
        } else if (rec.status === "ABSENT") {
          absent++;
          byClass[label].absent++;
          if (absentees.length < 30) {
            absentees.push({
              name: `${rec.student.firstName} ${rec.student.lastName}`,
              admissionNumber: rec.student.admissionNumber,
              classStream: label,
              status: rec.status,
              remarks: rec.remarks,
            });
          }
        } else if (rec.status === "LATE") {
          late++;
          byClass[label].late++;
        } else if (rec.status === "EXCUSED") {
          excused++;
          byClass[label].excused++;
          if (absentees.length < 30) {
            absentees.push({
              name: `${rec.student.firstName} ${rec.student.lastName}`,
              admissionNumber: rec.student.admissionNumber,
              classStream: label,
              status: rec.status,
              remarks: rec.remarks,
            });
          }
        }
      }
    }

    const markedStudents = present + absent + late + excused;
    const attendedCount = present + late;
    const attendanceRatePercent =
      markedStudents > 0 ? Math.round((attendedCount / markedStudents) * 1000) / 10 : null;

    return {
      date: dayStart.toISOString().split("T")[0],
      level: ctx.level,
      registersMarked: registers.length,
      totalActiveStudentsInScope: totalEnrolledStudents,
      markedStudents,
      present,
      absent,
      late,
      excused,
      attendanceRatePercent,
      latestAvailableRegisterDate: latestRegister?.date
        ? latestRegister.date.toISOString().split("T")[0]
        : null,
      note:
        registers.length === 0
          ? `No attendance registers have been submitted yet for ${dayStart.toISOString().split("T")[0]}.${
              latestRegister?.date
                ? ` Most recent register is from ${latestRegister.date.toISOString().split("T")[0]}.`
                : ""
            }`
          : undefined,
      byClass,
      absentees,
    };
  });
}

export async function getStudentAttendanceHistory(ctx: ApiContext, params: ApiQueryParams) {
  const query = strParam(params, "student") || strParam(params, "query") || "";
  const days = parsePositiveInt(params.days, 30, 365);
  if (!query) {
    return { error: "Please provide a student name or admission number." };
  }

  const students = await findStudentsByQuery(ctx.tenantId, query, ctx.level, 5);
  if (students.length === 0) {
    return { matches: [], message: `No student found matching "${query}".` };
  }

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const results = await Promise.all(
    students.map(async (student) => {
      const records = await prisma.attendanceRecord.findMany({
        where: {
          studentId: student.id,
          register: {
            tenantId: ctx.tenantId,
            date: { gte: since },
          },
        },
        include: {
          register: { select: { date: true } },
        },
        orderBy: { register: { date: "desc" } },
      });

      const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
      const nonPresentDates: Array<{ date: string; status: string; remarks: string | null }> = [];

      for (const r of records) {
        counts[r.status]++;
        if (r.status !== "PRESENT" && nonPresentDates.length < 15) {
          nonPresentDates.push({
            date: r.register.date.toISOString().split("T")[0],
            status: r.status,
            remarks: r.remarks,
          });
        }
      }

      const total = records.length;
      const rate =
        total > 0 ? Math.round(((counts.PRESENT + counts.LATE) / total) * 1000) / 10 : null;

      return {
        studentName: `${student.firstName} ${student.lastName}`,
        admissionNumber: student.admissionNumber,
        class: formatClassLabel(student.enrollments[0]),
        periodDays: days,
        totalMarkedDays: total,
        attendanceRatePercent: rate,
        counts,
        recentAbsencesOrLates: nonPresentDates,
      };
    })
  );

  return { matches: results };
}

export async function getDisciplineIncidents(ctx: ApiContext, params: ApiQueryParams) {
  const days = parsePositiveInt(params.days, 30, 365);
  const status = strParam(params, "status")?.toUpperCase();
  const severity = strParam(params, "severity")?.toUpperCase();
  const studentQuery = strParam(params, "student");
  const limit = parsePositiveInt(params.limit, 25, 100);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const incidents = await prisma.disciplinaryIncident.findMany({
    where: {
      tenantId: ctx.tenantId,
      incidentDate: { gte: since },
      ...(status === "OPEN" || status === "RESOLVED" ? { status } : {}),
      ...(severity === "MINOR" || severity === "MODERATE" || severity === "SEVERE" ? { severity } : {}),
      student: {
        ...studentLevelWhere(ctx.level),
        ...(studentQuery
          ? {
              OR: [
                { firstName: { contains: studentQuery, mode: "insensitive" } },
                { lastName: { contains: studentQuery, mode: "insensitive" } },
                { admissionNumber: { contains: studentQuery, mode: "insensitive" } },
              ],
            }
          : {}),
      },
    },
    include: {
      student: {
        include: {
          enrollments: {
            include: { class: { select: { name: true } }, stream: { select: { name: true } } },
            take: 1,
          },
        },
      },
      reportedBy: { select: { firstName: true, lastName: true } },
    },
    orderBy: { incidentDate: "desc" },
    take: limit,
  });

  const openCount = incidents.filter((i) => i.status === "OPEN").length;

  return {
    level: ctx.level,
    periodDays: days,
    totalReturned: incidents.length,
    openCount,
    incidents: incidents.map((i) => ({
      date: i.incidentDate.toISOString().split("T")[0],
      studentName: `${i.student.firstName} ${i.student.lastName}`,
      admissionNumber: i.student.admissionNumber,
      class: formatClassLabel(i.student.enrollments[0]),
      severity: i.severity,
      status: i.status,
      description: i.description,
      actionTaken: i.actionTaken,
      reportedBy: `${i.reportedBy.firstName} ${i.reportedBy.lastName}`,
    })),
  };
}

export async function getClubsAndActivities(ctx: ApiContext, _params: ApiQueryParams) {
  const activities = await prisma.extracurricularActivity.findMany({
    where: { tenantId: ctx.tenantId },
    include: {
      patron: { select: { firstName: true, lastName: true } },
      _count: { select: { memberships: true } },
    },
    orderBy: { name: "asc" },
  });

  return {
    totalActivities: activities.length,
    activities: activities.map((a) => ({
      name: a.name,
      type: a.activityType,
      patron: a.patron ? `${a.patron.firstName} ${a.patron.lastName}` : "Unassigned",
      memberCount: a._count.memberships,
    })),
  };
}

export async function getLeadershipOverview(ctx: ApiContext, _params: ApiQueryParams) {
  const [positions, elections] = await Promise.all([
    prisma.leadershipPosition.findMany({
      where: { tenantId: ctx.tenantId },
      include: {
        student: { select: { firstName: true, lastName: true, admissionNumber: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.election.findMany({
      where: { tenantId: ctx.tenantId },
      include: { candidates: { orderBy: { votes: "desc" } } },
      orderBy: { date: "desc" },
      take: 5,
    }),
  ]);

  return {
    positionsCount: positions.length,
    positions: positions.map((p) => ({
      title: p.title,
      category: p.category,
      term: p.term,
      status: p.status,
      holder: p.student ? `${p.student.firstName} ${p.student.lastName} (${p.student.admissionNumber})` : "Vacant",
    })),
    recentElections: elections.map((e) => ({
      title: e.title,
      date: e.date.toISOString().split("T")[0],
      status: e.status,
      voters: e.voters,
      topCandidates: e.candidates.slice(0, 5),
    })),
  };
}

export async function getEngagementOverview(ctx: ApiContext, _params: ApiQueryParams) {
  const [campaigns, events, surveys] = await Promise.all([
    prisma.engagementCampaign.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.engagementEvent.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { date: "desc" }, take: 10 }),
    prisma.engagementSurvey.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);

  return {
    campaigns: campaigns.map((c) => ({ name: c.name, target: c.target, status: c.status, conversion: c.conversion })),
    events: events.map((e) => ({ name: e.name, date: e.date.toISOString().split("T")[0], location: e.location, rsvps: e.rsvps })),
    surveys: surveys.map((s) => ({ name: s.name, audience: s.audience, responses: s.responses, status: s.status })),
  };
}
