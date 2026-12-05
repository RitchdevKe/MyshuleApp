import prisma from "@/lib/prisma";
import {
  ApiContext,
  ApiQueryParams,
  formatClassLabel,
  getActiveAcademicPeriod,
  parsePositiveInt,
  strParam,
  studentLevelWhere,
  withShortCache,
} from "../context";
import { getDailyAttendance, getDisciplineIncidents } from "./student-life";
import { getFeeDebtors, getFinanceOverviewSummary } from "./finance";
import { getClinicInventory, getClinicVisits, getInventoryStock } from "./operations";
import { getLeaveRequests } from "./human-resources";
import { computeAnomaliesFromData } from "./communication-admin-reports";

export async function getDashboardOverview(ctx: ApiContext, params: ApiQueryParams) {
  const cacheKey = `dash:overview:${ctx.tenantId}:${ctx.level}`;

  return withShortCache(cacheKey, 20_000, async () => {
    const levelFilter = studentLevelWhere(ctx.level);
    const [{ activeYear, activeTerm }, activeStudents, activeStaff, attendance, finance, clinic, leave] =
      await Promise.all([
        getActiveAcademicPeriod(ctx.tenantId),
        prisma.student.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE", ...levelFilter } }),
        prisma.staff.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE" } }),
        getDailyAttendance(ctx, params),
        getFinanceOverviewSummary(ctx, params),
        getClinicVisits(ctx, { ...params, days: 7, limit: 10 }),
        getLeaveRequests(ctx, params),
      ]);

    return {
      level: ctx.level,
      date: new Date().toISOString().split("T")[0],
      activeAcademicYear: activeYear?.name || null,
      activeAcademicTerm: activeTerm?.name || null,
      counts: {
        activeStudents,
        activeStaff,
        staffOnLeave: leave.currentlyOnLeaveCount,
        pendingLeaveRequests: leave.pendingCount,
      },
      attendanceToday: {
        present: attendance.present,
        absent: attendance.absent,
        late: attendance.late,
        excused: attendance.excused,
        markedStudents: attendance.markedStudents,
        ratePercent: attendance.attendanceRatePercent,
        note: attendance.note,
      },
      finance: {
        currency: "KES",
        collectedToday: finance.collectedToday.amount,
        totalCollected: finance.totalCollected,
        totalOutstanding: finance.totalOutstanding,
        collectionRatePercent: finance.collectionRatePercent,
        overdueInvoicesCount: finance.overdueInvoicesCount,
      },
      recentClinicVisitsLast7Days: clinic.totalVisits,
    };
  });
}

export async function getDailyBriefData(ctx: ApiContext, params: ApiQueryParams) {
  const cacheKey = `dash:brief:${ctx.tenantId}:${ctx.level}`;

  return withShortCache(cacheKey, 30_000, async () => {
    const levelFilter = studentLevelWhere(ctx.level);

    // Execute in compact waves to avoid starving small connection pools
    const [{ activeYear, activeTerm }, activeStudents, activeStaff, attendance, finance] =
      await Promise.all([
        getActiveAcademicPeriod(ctx.tenantId),
        prisma.student.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE", ...levelFilter } }),
        prisma.staff.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE" } }),
        getDailyAttendance(ctx, params),
        getFinanceOverviewSummary(ctx, params),
      ]);

    const [topDebtors, recentClinic, recentDiscipline, leave] = await Promise.all([
      getFeeDebtors(ctx, { ...params, limit: 5 }),
      getClinicVisits(ctx, { ...params, days: 14, limit: 15 }),
      getDisciplineIncidents(ctx, { ...params, days: 14, status: "OPEN", limit: 10 }),
      getLeaveRequests(ctx, params),
    ]);

    const [pendingAdmissions, clinicStock, storeStock, storedBrief] = await Promise.all([
      prisma.admissionApplication.count({
        where: { tenantId: ctx.tenantId, stage: { in: ["APPLIED", "REVIEW", "INTERVIEW"] } },
      }),
      getClinicInventory(ctx, params),
      getInventoryStock(ctx, params),
      prisma.aiDailyBrief.findFirst({
        where: { tenantId: ctx.tenantId },
        orderBy: { date: "desc" },
        select: { date: true, content: true },
      }),
    ]);

    const anomalies = computeAnomaliesFromData({
      level: ctx.level,
      finance,
      clinic: recentClinic,
      discipline: recentDiscipline,
      leave,
      clinicStock,
      storeStock,
    });

    return {
      generatedAt: new Date().toISOString(),
      level: ctx.level,
      activeYear: activeYear?.name || null,
      activeTerm: activeTerm?.name || null,
      schoolCounts: {
        activeStudents,
        activeStaff,
        staffOnLeave: leave.currentlyOnLeaveCount,
        pendingLeaveRequests: leave.pendingCount,
      },
      pendingAdmissions,
      attendanceToday: {
        date: attendance.date,
        present: attendance.present,
        absent: attendance.absent,
        late: attendance.late,
        markedStudents: attendance.markedStudents,
        ratePercent: attendance.attendanceRatePercent,
        note: attendance.note,
        absenteesSample: attendance.absentees.slice(0, 10),
      },
      finance: {
        currency: "KES",
        collectedToday: finance.collectedToday.amount,
        totalCollected: finance.totalCollected,
        totalOutstanding: finance.totalOutstanding,
        collectionRatePercent: finance.collectionRatePercent,
        overdueInvoicesCount: finance.overdueInvoicesCount,
        topDebtors: topDebtors.topDebtors,
      },
      healthLast14Days: {
        totalVisits: recentClinic.totalVisits,
        repeatVisitors: recentClinic.repeatVisitors,
        recentVisits: recentClinic.visits.slice(0, 8),
      },
      openDisciplineIncidents: recentDiscipline.incidents.slice(0, 5),
      staffLeave: {
        currentlyOnLeave: leave.currentlyOnLeave,
        pendingRequests: leave.pendingRequests.slice(0, 5),
      },
      alerts: anomalies.alerts,
      latestScheduledBriefDate: storedBrief?.date ? storedBrief.date.toISOString().split("T")[0] : null,
      latestScheduledBriefSummary: storedBrief?.content || null,
    };
  });
}

export async function globalQuickSearch(ctx: ApiContext, params: ApiQueryParams) {
  const query = strParam(params, "query") || "";
  const limit = parsePositiveInt(params.limit, 8, 25);
  if (!query) {
    return { error: "Please provide a search query." };
  }

  const tokens = query.trim().split(/\s+/).filter(Boolean);
  const nameFilter =
    tokens.length >= 2
      ? {
          OR: [
            {
              AND: [
                { firstName: { contains: tokens[0], mode: "insensitive" as const } },
                { lastName: { contains: tokens.slice(1).join(" "), mode: "insensitive" as const } },
              ],
            },
            { firstName: { contains: query, mode: "insensitive" as const } },
            { lastName: { contains: query, mode: "insensitive" as const } },
          ],
        }
      : {
          OR: [
            { firstName: { contains: query, mode: "insensitive" as const } },
            { lastName: { contains: query, mode: "insensitive" as const } },
          ],
        };

  const [students, staff, parents, classes, invoices] = await Promise.all([
    prisma.student.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...studentLevelWhere(ctx.level),
        OR: [
          ...nameFilter.OR,
          { admissionNumber: { contains: query, mode: "insensitive" } },
        ],
      },
      include: {
        enrollments: {
          include: { class: { select: { name: true } }, stream: { select: { name: true } } },
          take: 1,
        },
      },
      take: limit,
    }),
    prisma.staff.findMany({
      where: {
        tenantId: ctx.tenantId,
        OR: [
          ...nameFilter.OR,
          { employeeNumber: { contains: query, mode: "insensitive" } },
          { jobTitle: { contains: query, mode: "insensitive" } },
        ],
      },
      select: { firstName: true, lastName: true, employeeNumber: true, jobTitle: true, department: true, status: true },
      take: limit,
    }),
    prisma.parent.findMany({
      where: {
        tenantId: ctx.tenantId,
        OR: [...nameFilter.OR, { phonePrimary: { contains: query, mode: "insensitive" } }],
      },
      select: { firstName: true, lastName: true, phonePrimary: true },
      take: limit,
    }),
    prisma.class.findMany({
      where: { tenantId: ctx.tenantId, name: { contains: query, mode: "insensitive" } },
      select: { name: true, _count: { select: { enrollments: true } } },
      take: limit,
    }),
    prisma.invoice.findMany({
      where: { tenantId: ctx.tenantId, invoiceNumber: { contains: query, mode: "insensitive" } },
      include: { student: { select: { firstName: true, lastName: true, admissionNumber: true } } },
      take: limit,
    }),
  ]);

  return {
    query,
    level: ctx.level,
    students: students.map((s) => ({
      name: `${s.firstName} ${s.lastName}`,
      admissionNumber: s.admissionNumber,
      class: formatClassLabel(s.enrollments[0]),
      status: s.status,
    })),
    staff: staff.map((s) => ({
      name: `${s.firstName} ${s.lastName}`,
      employeeNumber: s.employeeNumber,
      jobTitle: s.jobTitle,
      department: s.department,
      status: s.status,
    })),
    parents: parents.map((p) => ({
      name: `${p.firstName} ${p.lastName}`,
      phone: p.phonePrimary,
    })),
    classes: classes.map((c) => ({ name: c.name, enrolled: c._count.enrollments })),
    invoices: invoices.map((i) => ({
      invoiceNumber: i.invoiceNumber,
      student: `${i.student.firstName} ${i.student.lastName}`,
      balanceDue: i.balanceDue,
      status: i.status,
    })),
  };
}
