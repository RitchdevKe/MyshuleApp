import prisma from "@/lib/prisma";
import { ApiContext, ApiQueryParams, getActiveAcademicPeriod, parsePositiveInt } from "../context";
import { getDailyAttendance, getDisciplineIncidents } from "./student-life";
import { getFinanceOverviewSummary } from "./finance";
import { getClinicInventory, getClinicVisits, getInventoryStock } from "./operations";
import { getLeaveRequests } from "./human-resources";

export async function getRecentAnnouncements(ctx: ApiContext, params: ApiQueryParams) {
  const limit = parsePositiveInt(params.limit, 15, 50);
  const announcements = await prisma.announcement.findMany({
    where: { tenantId: ctx.tenantId },
    include: { targetClass: { select: { name: true } } },
    orderBy: { publishDate: "desc" },
    take: limit,
  });

  return {
    count: announcements.length,
    announcements: announcements.map((a) => ({
      title: a.title,
      content: a.content,
      targetAudience: a.targetAudience,
      targetClass: a.targetClass?.name || null,
      publishDate: a.publishDate.toISOString().split("T")[0],
    })),
  };
}

export async function getCommunicationLogs(ctx: ApiContext, params: ApiQueryParams) {
  const days = parsePositiveInt(params.days, 14, 90);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const logs = await prisma.communicationLog.findMany({
    where: { tenantId: ctx.tenantId, sentAt: { gte: since } },
    orderBy: { sentAt: "desc" },
    take: 30,
  });

  const byChannel: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  for (const l of logs) {
    byChannel[l.channel] = (byChannel[l.channel] || 0) + 1;
    byStatus[l.status] = (byStatus[l.status] || 0) + 1;
  }

  return {
    periodDays: days,
    totalReturned: logs.length,
    byChannel,
    byStatus,
    recentLogs: logs.slice(0, 10).map((l) => ({
      channel: l.channel,
      recipient: l.contactAddress,
      subject: l.subject,
      status: l.status,
      sentAt: l.sentAt.toISOString().split("T")[0],
    })),
  };
}

export async function getSchoolProfileAndSettings(ctx: ApiContext, _params: ApiQueryParams) {
  const [tenant, { activeYear, activeTerm }, subscriptions, roleCounts] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: ctx.tenantId },
      include: { branches: true },
    }),
    getActiveAcademicPeriod(ctx.tenantId),
    prisma.tenantSubscription.findMany({
      where: { tenantId: ctx.tenantId },
      include: { module: { select: { name: true, isMandatory: true } } },
    }),
    prisma.tenantUser.groupBy({
      by: ["roleId"],
      where: { tenantId: ctx.tenantId },
      _count: true,
    }),
  ]);

  return {
    schoolName: tenant?.name,
    domainPrefix: tenant?.domainPrefix,
    status: tenant?.status,
    motto: tenant?.motto,
    contactEmail: tenant?.contactEmail,
    contactPhone: tenant?.contactPhone,
    timezone: tenant?.timezone,
    activeYear: activeYear?.name || null,
    activeTerm: activeTerm?.name || null,
    branches: tenant?.branches.map((b) => ({ name: b.name, levels: b.levelTypes })) || [],
    subscribedModules: subscriptions.map((s) => ({
      name: s.module.name,
      isMandatory: s.module.isMandatory,
      status: s.status,
    })),
    totalTenantUsers: roleCounts.reduce((s, r) => s + r._count, 0),
  };
}

export async function getUserActivityAndAudit(ctx: ApiContext, _params: ApiQueryParams) {
  const [pendingRequests, pendingInvitations, recentAudits] = await Promise.all([
    prisma.accessRequest.count({ where: { tenantId: ctx.tenantId, status: "PENDING" } }),
    prisma.userInvitation.count({ where: { tenantId: ctx.tenantId, status: "PENDING" } }),
    prisma.auditLog.findMany({
      where: { tenantId: ctx.tenantId },
      include: { user: { select: { email: true } } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  return {
    pendingAccessRequests: pendingRequests,
    pendingUserInvitations: pendingInvitations,
    recentAuditLogs: recentAudits.map((a) => ({
      action: a.action,
      entity: a.entityName,
      user: a.user.email,
      at: a.createdAt.toISOString(),
    })),
  };
}

export async function getExecutiveSummaryReport(ctx: ApiContext, params: ApiQueryParams) {
  const [attendance, finance, clinic, discipline, leave] = await Promise.all([
    getDailyAttendance(ctx, params),
    getFinanceOverviewSummary(ctx, params),
    getClinicVisits(ctx, { ...params, days: 30, limit: 15 }),
    getDisciplineIncidents(ctx, { ...params, days: 30, limit: 15 }),
    getLeaveRequests(ctx, params),
  ]);

  const [activeStudents, activeStaff, examAgg] = await Promise.all([
    prisma.student.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE" } }),
    prisma.staff.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE" } }),
    prisma.examResult.aggregate({
      where: { tenantId: ctx.tenantId, numericScore: { not: null } },
      _avg: { numericScore: true },
      _count: true,
    }),
  ]);

  return {
    level: ctx.level,
    activeStudents,
    activeStaff,
    attendanceToday: {
      present: attendance.present,
      absent: attendance.absent,
      late: attendance.late,
      marked: attendance.markedStudents,
      ratePercent: attendance.attendanceRatePercent,
      note: attendance.note,
    },
    finance: {
      totalInvoiced: finance.totalInvoiced,
      totalCollected: finance.totalCollected,
      totalOutstanding: finance.totalOutstanding,
      collectionRatePercent: finance.collectionRatePercent,
      overdueInvoices: finance.overdueInvoicesCount,
      collectedToday: finance.collectedToday.amount,
    },
    academicAverageScore: examAgg._avg.numericScore
      ? Math.round(examAgg._avg.numericScore * 10) / 10
      : null,
    clinicVisitsLast30Days: clinic.totalVisits,
    openDisciplineIncidents: discipline.openCount,
    staffOnLeave: leave.currentlyOnLeaveCount,
    pendingLeaveRequests: leave.pendingCount,
  };
}

export function computeAnomaliesFromData(data: {
  level: string;
  finance: Awaited<ReturnType<typeof getFinanceOverviewSummary>>;
  clinic: Awaited<ReturnType<typeof getClinicVisits>>;
  discipline: Awaited<ReturnType<typeof getDisciplineIncidents>>;
  leave: Awaited<ReturnType<typeof getLeaveRequests>>;
  clinicStock: Awaited<ReturnType<typeof getClinicInventory>>;
  storeStock: Awaited<ReturnType<typeof getInventoryStock>>;
}) {
  const { level, finance, clinic, discipline, leave, clinicStock, storeStock } = data;
  const alerts: Array<{ severity: "HIGH" | "MEDIUM" | "INFO"; area: string; summary: string }> = [];

  if (finance.overdueInvoicesCount > 0) {
    alerts.push({
      severity: "HIGH",
      area: "Finance",
      summary: `${finance.overdueInvoicesCount} overdue invoices with KES ${finance.totalOutstanding.toLocaleString()} total outstanding across ${finance.studentsWithBalanceCount} students.`,
    });
  }
  if (clinic.repeatVisitors.length > 0) {
    alerts.push({
      severity: "HIGH",
      area: "Health & Clinic",
      summary: `${clinic.repeatVisitors.length} student(s) visited the clinic multiple times in the last 14 days: ${clinic.repeatVisitors
        .slice(0, 3)
        .map((v) => `${v.studentName} (${v.visitCount} visits)`)
        .join(", ")}.`,
    });
  }
  if (discipline.openCount > 0) {
    alerts.push({
      severity: discipline.incidents.some((i) => i.severity === "SEVERE") ? "HIGH" : "MEDIUM",
      area: "Discipline",
      summary: `${discipline.openCount} open disciplinary incident(s) awaiting resolution.`,
    });
  }
  if (leave.pendingCount > 0) {
    alerts.push({
      severity: "MEDIUM",
      area: "HR & Leave",
      summary: `${leave.pendingCount} pending staff leave request(s) require review.`,
    });
  }
  if (clinicStock.lowOrOutOfStock.length > 0 || storeStock.lowStockItems.length > 0) {
    alerts.push({
      severity: "MEDIUM",
      area: "Inventory & Clinic Stock",
      summary: `${clinicStock.lowOrOutOfStock.length} clinic item(s) and ${storeStock.lowStockItems.length} store item(s) are low or out of stock.`,
    });
  }

  return {
    level,
    alertCount: alerts.length,
    alerts,
  };
}

export async function getAnomalyAlerts(ctx: ApiContext, params: ApiQueryParams) {
  const [finance, clinic, discipline, leave, clinicStock, storeStock] = await Promise.all([
    getFinanceOverviewSummary(ctx, params),
    getClinicVisits(ctx, { ...params, days: 14, limit: 30 }),
    getDisciplineIncidents(ctx, { ...params, days: 30, status: "OPEN", limit: 20 }),
    getLeaveRequests(ctx, params),
    getClinicInventory(ctx, params),
    getInventoryStock(ctx, params),
  ]);

  return computeAnomaliesFromData({
    level: ctx.level,
    finance,
    clinic,
    discipline,
    leave,
    clinicStock,
    storeStock,
  });
}
