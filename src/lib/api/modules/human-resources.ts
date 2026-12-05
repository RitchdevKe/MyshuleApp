import prisma from "@/lib/prisma";
import { ApiContext, ApiQueryParams, parsePositiveInt, strParam } from "../context";

export async function getStaffDirectory(ctx: ApiContext, params: ApiQueryParams) {
  const query = strParam(params, "query") || strParam(params, "staff") || "";
  const department = strParam(params, "department")?.toUpperCase();
  const status = strParam(params, "status")?.toUpperCase();
  const limit = parsePositiveInt(params.limit, 30, 100);

  const [staff, totalActive] = await Promise.all([
    prisma.staff.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...(status ? { status: status as any } : {}),
        ...(department ? { department: department as any } : {}),
        ...(query
          ? {
              OR: [
                { firstName: { contains: query, mode: "insensitive" } },
                { lastName: { contains: query, mode: "insensitive" } },
                { employeeNumber: { contains: query, mode: "insensitive" } },
                { jobTitle: { contains: query, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        user: { select: { email: true, phoneNumber: true } },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      take: limit,
    }),
    prisma.staff.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE" } }),
  ]);

  const byDepartment: Record<string, number> = {};
  for (const s of staff) {
    byDepartment[s.department] = (byDepartment[s.department] || 0) + 1;
  }

  return {
    totalActiveStaff: totalActive,
    returnedCount: staff.length,
    byDepartment,
    staff: staff.map((s) => ({
      name: `${s.firstName} ${s.lastName}`,
      employeeNumber: s.employeeNumber,
      jobTitle: s.jobTitle,
      department: s.department,
      status: s.status,
      email: s.user.email,
      phone: s.user.phoneNumber,
    })),
  };
}

export async function getLeaveRequests(ctx: ApiContext, params: ApiQueryParams) {
  const status = strParam(params, "status");
  const now = new Date();

  const [requests, staffOnLeaveStatus] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...(status ? { status: { equals: status, mode: "insensitive" } } : {}),
      },
      include: {
        staff: { select: { firstName: true, lastName: true, jobTitle: true, department: true } },
      },
      orderBy: { startDate: "desc" },
      take: 30,
    }),
    prisma.staff.findMany({
      where: { tenantId: ctx.tenantId, status: "ON_LEAVE" },
      select: { firstName: true, lastName: true, jobTitle: true, department: true },
    }),
  ]);

  const currentlyOnLeave = requests.filter(
    (r) => r.status.toUpperCase() === "APPROVED" && r.startDate <= now && r.endDate >= now
  );
  const pendingRequests = requests.filter((r) => r.status.toUpperCase() === "PENDING");

  return {
    currentlyOnLeaveCount: Math.max(currentlyOnLeave.length, staffOnLeaveStatus.length),
    pendingCount: pendingRequests.length,
    currentlyOnLeave: currentlyOnLeave.map((r) => ({
      staffName: `${r.staff.firstName} ${r.staff.lastName}`,
      jobTitle: r.staff.jobTitle,
      department: r.staff.department,
      type: r.type,
      startDate: r.startDate.toISOString().split("T")[0],
      endDate: r.endDate.toISOString().split("T")[0],
    })),
    staffMarkedOnLeave: staffOnLeaveStatus.map((s) => ({
      staffName: `${s.firstName} ${s.lastName}`,
      jobTitle: s.jobTitle,
      department: s.department,
    })),
    pendingRequests: pendingRequests.map((r) => ({
      staffName: `${r.staff.firstName} ${r.staff.lastName}`,
      type: r.type,
      startDate: r.startDate.toISOString().split("T")[0],
      endDate: r.endDate.toISOString().split("T")[0],
      reason: r.reason,
    })),
  };
}

export async function getPayrollSummary(ctx: ApiContext, _params: ApiQueryParams) {
  const runs = await prisma.payrollRun.findMany({
    where: { tenantId: ctx.tenantId },
    include: {
      payslips: {
        select: { basicPay: true, allowances: true, deductions: true, netPay: true },
      },
    },
    orderBy: { date: "desc" },
    take: 5,
  });

  return {
    currency: "KES",
    recentRuns: runs.map((r) => ({
      period: r.period,
      date: r.date.toISOString().split("T")[0],
      status: r.status,
      payslipCount: r.payslips.length,
      totalBasicPay: r.payslips.reduce((s, p) => s + p.basicPay, 0),
      totalAllowances: r.payslips.reduce((s, p) => s + p.allowances, 0),
      totalDeductions: r.payslips.reduce((s, p) => s + p.deductions, 0),
      totalNetPay: r.payslips.reduce((s, p) => s + p.netPay, 0),
    })),
  };
}

export async function getRecruitmentOverview(ctx: ApiContext, _params: ApiQueryParams) {
  const [openings, upcomingInterviews] = await Promise.all([
    prisma.jobOpening.findMany({
      where: { tenantId: ctx.tenantId },
      include: { _count: { select: { applicants: true } } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.interview.findMany({
      where: { tenantId: ctx.tenantId, scheduledDate: { gte: new Date() }, status: "Scheduled" },
      include: {
        applicant: { select: { firstName: true, lastName: true } },
        staff: { select: { firstName: true, lastName: true } },
      },
      orderBy: { scheduledDate: "asc" },
      take: 10,
    }),
  ]);

  return {
    activeOpeningsCount: openings.filter((o) => o.status === "Active").length,
    openings: openings.map((o) => ({
      title: o.title,
      department: o.department,
      type: o.type,
      status: o.status,
      applicants: o._count.applicants,
    })),
    upcomingInterviews: upcomingInterviews.map((i) => ({
      candidate: `${i.applicant.firstName} ${i.applicant.lastName}`,
      interviewer: `${i.staff.firstName} ${i.staff.lastName}`,
      date: i.scheduledDate.toISOString().split("T")[0],
    })),
  };
}

export async function getPerformanceAndTraining(ctx: ApiContext, _params: ApiQueryParams) {
  const [appraisals, pendingTraining] = await Promise.all([
    prisma.appraisal.findMany({
      where: { tenantId: ctx.tenantId },
      include: { staff: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.trainingRequest.findMany({
      where: { tenantId: ctx.tenantId, status: "Pending" },
      include: { staff: { select: { firstName: true, lastName: true } } },
      take: 10,
    }),
  ]);

  return {
    appraisals: appraisals.map((a) => ({
      staff: `${a.staff.firstName} ${a.staff.lastName}`,
      type: a.type,
      status: a.status,
      score: a.score,
    })),
    pendingTrainingRequests: pendingTraining.map((t) => ({
      staff: `${t.staff.firstName} ${t.staff.lastName}`,
      courseTitle: t.courseTitle,
      cost: t.cost,
    })),
  };
}

export async function getHRWelfare(ctx: ApiContext, _params: ApiQueryParams) {
  const [grievances, actions] = await Promise.all([
    prisma.grievance.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.disciplinaryAction.findMany({
      where: { tenantId: ctx.tenantId },
      include: { staff: { select: { firstName: true, lastName: true } } },
      orderBy: { date: "desc" },
      take: 15,
    }),
  ]);

  return {
    openGrievancesCount: grievances.filter((g) => g.status !== "Resolved").length,
    grievances: grievances.map((g) => ({
      subject: g.subject,
      category: g.category,
      severity: g.severity,
      status: g.status,
    })),
    disciplinaryActions: actions.map((a) => ({
      staff: `${a.staff.firstName} ${a.staff.lastName}`,
      offense: a.offense,
      action: a.action,
      status: a.status,
      date: a.date.toISOString().split("T")[0],
    })),
  };
}
