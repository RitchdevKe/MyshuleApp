"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";
import {
  LEAVE_TYPES,
  isTrackedLeave,
  parseDay,
  dayString,
  todayString,
  workingDays,
} from "@/app/dashboard/human-resources/attendance-leave/_lib/shared";

type Result = { ok: true; id?: string } | { ok: false; error: string };
const TX = { maxWait: 15000, timeout: 30000 };
const LEAVE_TYPE_VALUES: string[] = LEAVE_TYPES.map((t) => t.value);

class UserError extends Error {}
function fail(e: unknown, what: string): Result {
  if (e instanceof UserError) return { ok: false, error: e.message };
  console.error(`attendance-leave: ${what} failed`, e);
  return { ok: false, error: `Could not ${what}. Please try again.` };
}

async function activeStaff(tenantId: string) {
  return prisma.staff.findMany({
    where: { tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
    select: { id: true, firstName: true, lastName: true, employeeNumber: true, department: true, jobTitle: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

async function staffInTenant(tenantId: string, staffId: string) {
  if (!staffId) throw new UserError("Choose a staff member.");
  const s = await prisma.staff.findFirst({ where: { id: staffId, tenantId }, select: { id: true, firstName: true, lastName: true, status: true } });
  if (!s) throw new UserError("Staff member not found in this school.");
  return s;
}

// ---------------------------------------------------------------------------
// Header stats
// ---------------------------------------------------------------------------

export async function getAttendanceLayoutStats() {
  const { tenantId } = await getActor();
  const today = parseDay(todayString())!;
  try {
    const [present, onLeave, pendingRequests, timesheetsDue] = await Promise.all([
      prisma.timesheet.findMany({
        where: { tenantId, periodStart: { lte: today }, periodEnd: { gte: today }, regularHours: { gt: 0 } },
        select: { staffId: true },
        distinct: ["staffId"],
      }),
      prisma.leaveRequest.findMany({
        where: { tenantId, status: "Approved", startDate: { lte: today }, endDate: { gte: today } },
        select: { staffId: true },
        distinct: ["staffId"],
      }),
      prisma.leaveRequest.count({ where: { tenantId, status: "Pending" } }),
      prisma.timesheet.count({ where: { tenantId, status: "Submitted" } }),
    ]);
    return { presentToday: present.length, onLeave: onLeave.length, pendingRequests, timesheetsDue };
  } catch (error) {
    console.error("getAttendanceLayoutStats error:", error);
    return { presentToday: 0, onLeave: 0, pendingRequests: 0, timesheetsDue: 0 };
  }
}

// ---------------------------------------------------------------------------
// Leave requests
// ---------------------------------------------------------------------------

export async function getLeaveRequestsData() {
  const { tenantId } = await getActor();
  const [requests, staff, balances] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { tenantId },
      include: { staff: { select: { firstName: true, lastName: true, employeeNumber: true, department: true } } },
      orderBy: [{ startDate: "desc" }],
      take: 500,
    }),
    activeStaff(tenantId),
    prisma.leaveBalance.findMany({ where: { tenantId }, select: { staffId: true, type: true, allocated: true, used: true } }),
  ]);
  const ids = requests.map((r) => r.id);
  const decisions = ids.length
    ? await prisma.auditLog.findMany({
        where: { tenantId, entityName: "LeaveRequest", entityId: { in: ids }, action: { in: ["APPROVE", "REJECT", "CANCEL"] } },
        select: { entityId: true, action: true, userId: true, details: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const names = await userNames(tenantId, [...requests.map((r) => r.createdById), ...decisions.map((d) => d.userId)]);
  const lastDecision = new Map<string, (typeof decisions)[number]>();
  for (const d of decisions) if (d.entityId && !lastDecision.has(d.entityId)) lastDecision.set(d.entityId, d);

  return {
    requests: requests.map((r) => {
      const d = lastDecision.get(r.id);
      const det = (d?.details ?? {}) as { reason?: string };
      return {
        id: r.id,
        staffId: r.staffId,
        staffName: `${r.staff.firstName} ${r.staff.lastName}`,
        employeeNumber: r.staff.employeeNumber,
        department: r.staff.department,
        type: r.type,
        startDate: dayString(r.startDate),
        endDate: dayString(r.endDate),
        days: workingDays(r.startDate, r.endDate),
        reason: r.reason ?? "",
        status: r.status,
        appliedBy: r.createdById ? names.get(r.createdById) ?? null : null,
        appliedAt: r.createdAt.toISOString(),
        decidedBy: d ? names.get(d.userId) ?? null : null,
        decidedAt: d ? d.createdAt.toISOString() : null,
        decisionNote: det.reason ?? null,
      };
    }),
    staff: staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, employeeNumber: s.employeeNumber, department: s.department })),
    balances: balances.map((b) => ({ staffId: b.staffId, type: b.type, remaining: b.allocated - b.used })),
  };
}

type LeaveInput = { staffId: string; type: string; startDate: string; endDate: string; reason?: string };

async function validateLeave(tenantId: string, input: LeaveInput, excludeId?: string) {
  await staffInTenant(tenantId, input.staffId);
  if (!LEAVE_TYPE_VALUES.includes(input.type)) throw new UserError("Choose a leave type.");
  const start = parseDay(input.startDate);
  const end = parseDay(input.endDate);
  if (!start || !end) throw new UserError("Enter valid start and end dates.");
  if (end < start) throw new UserError("End date cannot be before the start date.");
  const days = workingDays(start, end);
  if (days <= 0) throw new UserError("The selected dates contain no working days (Mon-Fri).");
  const reason = (input.reason ?? "").trim();
  if (reason.length > 500) throw new UserError("Reason is too long (max 500 characters).");

  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      tenantId,
      staffId: input.staffId,
      status: { in: ["Pending", "Approved"] },
      startDate: { lte: end },
      endDate: { gte: start },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { type: true, status: true, startDate: true, endDate: true },
  });
  if (overlap)
    throw new UserError(
      `Overlaps a ${overlap.status.toLowerCase()} ${overlap.type} leave (${dayString(overlap.startDate)} to ${dayString(overlap.endDate)}).`,
    );

  if (isTrackedLeave(input.type)) {
    const bal = await prisma.leaveBalance.findUnique({
      where: { tenantId_staffId_type: { tenantId, staffId: input.staffId, type: input.type } },
    });
    if (!bal) throw new UserError(`No ${input.type} leave entitlement is set for this staff member. Set one on Leave Balances first.`);
    const pending = await prisma.leaveRequest.findMany({
      where: { tenantId, staffId: input.staffId, type: input.type, status: "Pending", ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { startDate: true, endDate: true },
    });
    const pendingDays = pending.reduce((n, p) => n + workingDays(p.startDate, p.endDate), 0);
    const available = bal.allocated - bal.used - pendingDays;
    if (days > available)
      throw new UserError(
        `Not enough ${input.type} leave: ${days} day(s) requested, ${available} available` +
          (pendingDays ? ` (${pendingDays} already pending).` : "."),
      );
  }
  return { start, end, days, reason: reason || null };
}

export async function applyLeave(input: LeaveInput): Promise<Result> {
  const actor = await getActor();
  try {
    const v = await validateLeave(actor.tenantId, input);
    const row = await prisma.leaveRequest.create({
      data: {
        tenantId: actor.tenantId,
        ...stampCreate(actor),
        staffId: input.staffId,
        type: input.type,
        startDate: v.start,
        endDate: v.end,
        reason: v.reason,
        status: "Pending",
      },
    });
    await audit(actor, "CREATE", "LeaveRequest", row.id, { staffId: input.staffId, type: input.type, start: input.startDate, end: input.endDate, days: v.days });
    return { ok: true, id: row.id };
  } catch (e) {
    return fail(e, "submit the leave request");
  }
}

export async function updateLeave(id: string, input: LeaveInput): Promise<Result> {
  const actor = await getActor();
  try {
    const cur = await prisma.leaveRequest.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!cur) throw new UserError("Leave request not found.");
    if (cur.status !== "Pending") throw new UserError("Only pending requests can be edited.");
    const v = await validateLeave(actor.tenantId, input, id);
    const r = await prisma.leaveRequest.updateMany({
      where: { id, tenantId: actor.tenantId, status: "Pending" },
      data: { staffId: input.staffId, type: input.type, startDate: v.start, endDate: v.end, reason: v.reason, ...stampUpdate(actor) },
    });
    if (r.count !== 1) throw new UserError("This request was changed by someone else. Reload and try again.");
    await audit(actor, "UPDATE", "LeaveRequest", id, { type: input.type, start: input.startDate, end: input.endDate, days: v.days });
    return { ok: true, id };
  } catch (e) {
    return fail(e, "update the leave request");
  }
}

export async function approveLeave(id: string, note?: string): Promise<Result> {
  const actor = await getActor();
  try {
    const days = await prisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findFirst({ where: { id, tenantId: actor.tenantId } });
      if (!req) throw new UserError("Leave request not found.");
      if (req.status !== "Pending") throw new UserError(`This request is already ${req.status.toLowerCase()}.`);
      const days = workingDays(req.startDate, req.endDate);
      const clash = await tx.leaveRequest.findFirst({
        where: { tenantId: actor.tenantId, staffId: req.staffId, status: "Approved", startDate: { lte: req.endDate }, endDate: { gte: req.startDate } },
        select: { id: true },
      });
      if (clash) throw new UserError("Overlaps leave that is already approved for this staff member.");
      if (isTrackedLeave(req.type)) {
        const bal = await tx.leaveBalance.findUnique({ where: { tenantId_staffId_type: { tenantId: actor.tenantId, staffId: req.staffId, type: req.type } } });
        if (!bal) throw new UserError(`No ${req.type} leave entitlement is set for this staff member.`);
        if (bal.allocated - bal.used < days)
          throw new UserError(`Not enough ${req.type} leave: ${days} day(s) requested, ${bal.allocated - bal.used} remaining.`);
        // Guard on the value we read so a concurrent approval cannot push the balance negative.
        const upd = await tx.leaveBalance.updateMany({
          where: { id: bal.id, tenantId: actor.tenantId, used: bal.used },
          data: { used: bal.used + days, ...stampUpdate(actor) },
        });
        if (upd.count !== 1) throw new UserError("The leave balance changed while approving. Please try again.");
      }
      const r = await tx.leaveRequest.updateMany({
        where: { id, tenantId: actor.tenantId, status: "Pending" },
        data: { status: "Approved", ...stampUpdate(actor) },
      });
      if (r.count !== 1) throw new UserError("This request was changed by someone else. Reload and try again.");
      return days;
    }, TX);
    await audit(actor, "APPROVE", "LeaveRequest", id, { days, ...(note?.trim() ? { reason: note.trim().slice(0, 500) } : {}) });
    return { ok: true, id };
  } catch (e) {
    return fail(e, "approve the leave request");
  }
}

export async function rejectLeave(id: string, reason: string): Promise<Result> {
  const actor = await getActor();
  try {
    const why = (reason ?? "").trim();
    if (why.length < 3) throw new UserError("Give a reason for rejecting (at least 3 characters).");
    const r = await prisma.leaveRequest.updateMany({
      where: { id, tenantId: actor.tenantId, status: "Pending" },
      data: { status: "Rejected", ...stampUpdate(actor) },
    });
    if (r.count !== 1) throw new UserError("Only pending requests can be rejected.");
    await audit(actor, "REJECT", "LeaveRequest", id, { reason: why.slice(0, 500) });
    return { ok: true, id };
  } catch (e) {
    return fail(e, "reject the leave request");
  }
}

/** Cancels a pending or approved request. Cancelling approved leave returns its days to the balance. */
export async function cancelLeave(id: string, reason: string): Promise<Result> {
  const actor = await getActor();
  try {
    const why = (reason ?? "").trim();
    if (why.length < 3) throw new UserError("Give a reason for cancelling (at least 3 characters).");
    const restored = await prisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findFirst({ where: { id, tenantId: actor.tenantId } });
      if (!req) throw new UserError("Leave request not found.");
      if (req.status !== "Pending" && req.status !== "Approved") throw new UserError(`A ${req.status.toLowerCase()} request cannot be cancelled.`);
      let restored = 0;
      if (req.status === "Approved" && isTrackedLeave(req.type)) {
        const days = workingDays(req.startDate, req.endDate);
        const bal = await tx.leaveBalance.findUnique({ where: { tenantId_staffId_type: { tenantId: actor.tenantId, staffId: req.staffId, type: req.type } } });
        if (bal) {
          restored = Math.min(days, bal.used);
          await tx.leaveBalance.updateMany({
            where: { id: bal.id, tenantId: actor.tenantId },
            data: { used: bal.used - restored, ...stampUpdate(actor) },
          });
        }
      }
      const r = await tx.leaveRequest.updateMany({
        where: { id, tenantId: actor.tenantId, status: req.status },
        data: { status: "Cancelled", ...stampUpdate(actor) },
      });
      if (r.count !== 1) throw new UserError("This request was changed by someone else. Reload and try again.");
      return restored;
    }, TX);
    await audit(actor, "CANCEL", "LeaveRequest", id, { reason: why.slice(0, 500), daysRestored: restored });
    return { ok: true, id };
  } catch (e) {
    return fail(e, "cancel the leave request");
  }
}

/** Deletes a request that never took effect (pending, rejected or cancelled). Approved leave must be cancelled instead. */
export async function deleteLeave(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const r = await prisma.leaveRequest.deleteMany({ where: { id, tenantId: actor.tenantId, status: { in: ["Pending", "Rejected", "Cancelled"] } } });
    if (r.count !== 1) throw new UserError("Only pending, rejected or cancelled requests can be deleted. Cancel approved leave instead.");
    await audit(actor, "DELETE", "LeaveRequest", id);
    return { ok: true, id };
  } catch (e) {
    return fail(e, "delete the leave request");
  }
}

// ---------------------------------------------------------------------------
// Leave balances
// ---------------------------------------------------------------------------

export async function getLeaveBalancesData() {
  const { tenantId } = await getActor();
  const [staff, balances, pending] = await Promise.all([
    activeStaff(tenantId),
    prisma.leaveBalance.findMany({ where: { tenantId } }),
    prisma.leaveRequest.findMany({ where: { tenantId, status: "Pending" }, select: { staffId: true, type: true, startDate: true, endDate: true } }),
  ]);
  const names = await userNames(tenantId, balances.map((b) => b.updatedById));
  const pend = new Map<string, number>();
  for (const p of pending) {
    const k = `${p.staffId}|${p.type}`;
    pend.set(k, (pend.get(k) ?? 0) + workingDays(p.startDate, p.endDate));
  }
  return {
    staff: staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, employeeNumber: s.employeeNumber, department: s.department })),
    balances: balances.map((b) => ({
      staffId: b.staffId,
      type: b.type,
      allocated: b.allocated,
      used: b.used,
      remaining: b.allocated - b.used,
      pending: pend.get(`${b.staffId}|${b.type}`) ?? 0,
      updatedBy: b.updatedById ? names.get(b.updatedById) ?? null : null,
    })),
  };
}

export async function setLeaveEntitlement(input: { staffId: string; type: string; allocated: number }): Promise<Result> {
  const actor = await getActor();
  try {
    await staffInTenant(actor.tenantId, input.staffId);
    if (!LEAVE_TYPES.some((t) => t.value === input.type && t.tracked)) throw new UserError("Choose a leave type that has an entitlement.");
    const allocated = Number(input.allocated);
    if (!Number.isInteger(allocated) || allocated < 0 || allocated > 365) throw new UserError("Entitlement must be a whole number of days between 0 and 365.");
    const key = { tenantId_staffId_type: { tenantId: actor.tenantId, staffId: input.staffId, type: input.type } };
    const cur = await prisma.leaveBalance.findUnique({ where: key });
    if (cur) {
      if (allocated < cur.used) throw new UserError(`Entitlement cannot be below the ${cur.used} day(s) already taken.`);
      await prisma.leaveBalance.updateMany({ where: { id: cur.id, tenantId: actor.tenantId }, data: { allocated, ...stampUpdate(actor) } });
      await audit(actor, "UPDATE", "LeaveBalance", cur.id, { type: input.type, from: cur.allocated, to: allocated });
      return { ok: true, id: cur.id };
    }
    const row = await prisma.leaveBalance.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), staffId: input.staffId, type: input.type, allocated, used: 0 },
    });
    await audit(actor, "CREATE", "LeaveBalance", row.id, { staffId: input.staffId, type: input.type, allocated });
    return { ok: true, id: row.id };
  } catch (e) {
    return fail(e, "save the entitlement");
  }
}

// ---------------------------------------------------------------------------
// Timesheets
// ---------------------------------------------------------------------------

export async function getTimesheetsData() {
  const { tenantId } = await getActor();
  const [rows, staff] = await Promise.all([
    prisma.timesheet.findMany({
      where: { tenantId },
      include: { staff: { select: { firstName: true, lastName: true, employeeNumber: true, department: true } } },
      orderBy: [{ periodStart: "desc" }],
      take: 500,
    }),
    activeStaff(tenantId),
  ]);
  const names = await userNames(tenantId, rows.flatMap((r) => [r.createdById, r.updatedById]));
  return {
    timesheets: rows.map((r) => ({
      id: r.id,
      staffId: r.staffId,
      staffName: `${r.staff.firstName} ${r.staff.lastName}`,
      employeeNumber: r.staff.employeeNumber,
      department: r.staff.department,
      periodStart: dayString(r.periodStart),
      periodEnd: dayString(r.periodEnd),
      regularHours: r.regularHours,
      overtimeHours: r.overtimeHours,
      status: r.status,
      addedBy: r.createdById ? names.get(r.createdById) ?? null : null,
      updatedBy: r.updatedById ? names.get(r.updatedById) ?? null : null,
    })),
    staff: staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, employeeNumber: s.employeeNumber, department: s.department })),
  };
}

type TimesheetInput = { staffId: string; periodStart: string; periodEnd: string; regularHours: number; overtimeHours: number };

async function validateTimesheet(tenantId: string, input: TimesheetInput, excludeId?: string) {
  await staffInTenant(tenantId, input.staffId);
  const start = parseDay(input.periodStart);
  const end = parseDay(input.periodEnd);
  if (!start || !end) throw new UserError("Enter valid period start and end dates.");
  if (end < start) throw new UserError("Period end cannot be before the period start.");
  const calDays = Math.round((end.getTime() - start.getTime()) / 86400_000) + 1;
  if (calDays > 31) throw new UserError("A timesheet can cover at most 31 days.");
  const regular = Number(input.regularHours);
  const overtime = Number(input.overtimeHours);
  if (!Number.isFinite(regular) || regular < 0) throw new UserError("Regular hours must be zero or more.");
  if (!Number.isFinite(overtime) || overtime < 0) throw new UserError("Overtime hours must be zero or more.");
  if (regular + overtime > calDays * 24) throw new UserError(`Total hours cannot exceed ${calDays * 24} for a ${calDays}-day period.`);
  const overlap = await prisma.timesheet.findFirst({
    where: { tenantId, staffId: input.staffId, periodStart: { lte: end }, periodEnd: { gte: start }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { periodStart: true, periodEnd: true },
  });
  if (overlap) throw new UserError(`Overlaps an existing timesheet for this staff member (${dayString(overlap.periodStart)} to ${dayString(overlap.periodEnd)}).`);
  return { start, end, regular: Math.round(regular * 100) / 100, overtime: Math.round(overtime * 100) / 100 };
}

export async function saveTimesheet(input: TimesheetInput & { id?: string }): Promise<Result> {
  const actor = await getActor();
  try {
    if (input.id) {
      const cur = await prisma.timesheet.findFirst({ where: { id: input.id, tenantId: actor.tenantId } });
      if (!cur) throw new UserError("Timesheet not found.");
      if (cur.status !== "Draft" && cur.status !== "Rejected") throw new UserError(`A ${cur.status.toLowerCase()} timesheet cannot be edited.`);
      const v = await validateTimesheet(actor.tenantId, input, input.id);
      const r = await prisma.timesheet.updateMany({
        where: { id: input.id, tenantId: actor.tenantId, status: cur.status },
        data: { staffId: input.staffId, periodStart: v.start, periodEnd: v.end, regularHours: v.regular, overtimeHours: v.overtime, status: "Draft", ...stampUpdate(actor) },
      });
      if (r.count !== 1) throw new UserError("This timesheet was changed by someone else. Reload and try again.");
      await audit(actor, "UPDATE", "Timesheet", input.id, { start: input.periodStart, end: input.periodEnd, regular: v.regular, overtime: v.overtime });
      return { ok: true, id: input.id };
    }
    const v = await validateTimesheet(actor.tenantId, input);
    const row = await prisma.timesheet.create({
      data: {
        tenantId: actor.tenantId,
        ...stampCreate(actor),
        staffId: input.staffId,
        periodStart: v.start,
        periodEnd: v.end,
        regularHours: v.regular,
        overtimeHours: v.overtime,
        status: "Draft",
      },
    });
    await audit(actor, "CREATE", "Timesheet", row.id, { staffId: input.staffId, start: input.periodStart, end: input.periodEnd, regular: v.regular, overtime: v.overtime });
    return { ok: true, id: row.id };
  } catch (e) {
    return fail(e, "save the timesheet");
  }
}

const TS_TRANSITIONS: Record<string, string[]> = {
  Submitted: ["Draft", "Rejected"],
  Approved: ["Submitted"],
  Rejected: ["Submitted"],
  Draft: ["Submitted", "Approved"], // Draft <- Submitted = recall; <- Approved = reopen
};

export async function setTimesheetStatus(id: string, status: string, note?: string): Promise<Result> {
  const actor = await getActor();
  try {
    const from = TS_TRANSITIONS[status];
    if (!from) throw new UserError("Unknown timesheet status.");
    if (status === "Rejected" && (note ?? "").trim().length < 3) throw new UserError("Give a reason for rejecting (at least 3 characters).");
    const r = await prisma.timesheet.updateMany({
      where: { id, tenantId: actor.tenantId, status: { in: from } },
      data: { status, ...stampUpdate(actor) },
    });
    if (r.count !== 1) throw new UserError(`This timesheet cannot be moved to ${status} from its current status.`);
    const action = status === "Approved" ? "APPROVE" : status === "Rejected" ? "REJECT" : status === "Submitted" ? "SUBMIT" : "UPDATE";
    await audit(actor, action, "Timesheet", id, { status, ...(note?.trim() ? { reason: note.trim().slice(0, 500) } : {}) });
    return { ok: true, id };
  } catch (e) {
    return fail(e, "update the timesheet status");
  }
}

export async function deleteTimesheet(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const r = await prisma.timesheet.deleteMany({ where: { id, tenantId: actor.tenantId, status: { in: ["Draft", "Rejected"] } } });
    if (r.count !== 1) throw new UserError("Only draft or rejected timesheets can be deleted.");
    await audit(actor, "DELETE", "Timesheet", id);
    return { ok: true, id };
  } catch (e) {
    return fail(e, "delete the timesheet");
  }
}

// ---------------------------------------------------------------------------
// Daily staff attendance
// Stored as one-day Timesheet rows (periodStart = periodEnd = date): hours > 0 = present, 0 = absent.
// Approved leave covering the date shows as "On leave". (A dedicated StaffAttendance table is a schema request.)
// ---------------------------------------------------------------------------

export async function getStaffAttendanceDay(date: string) {
  const { tenantId } = await getActor();
  const day = parseDay(date) ?? parseDay(todayString())!;
  const [staff, leave, sheets] = await Promise.all([
    activeStaff(tenantId),
    prisma.leaveRequest.findMany({
      where: { tenantId, status: { in: ["Approved", "Pending"] }, startDate: { lte: day }, endDate: { gte: day } },
      select: { staffId: true, type: true, status: true, startDate: true, endDate: true },
    }),
    prisma.timesheet.findMany({
      where: { tenantId, periodStart: { lte: day }, periodEnd: { gte: day } },
      select: { id: true, staffId: true, periodStart: true, periodEnd: true, regularHours: true, overtimeHours: true, status: true, updatedById: true },
    }),
  ]);
  const names = await userNames(tenantId, sheets.map((s) => s.updatedById));
  const leaveBy = new Map<string, (typeof leave)[number]>();
  for (const l of leave) if (l.status === "Approved" || !leaveBy.has(l.staffId)) leaveBy.set(l.staffId, l);
  const sheetBy = new Map(sheets.map((s) => [s.staffId, s]));

  const rows = staff.map((s) => {
    const l = leaveBy.get(s.id);
    const t = sheetBy.get(s.id);
    const single = t && t.periodStart.getTime() === t.periodEnd.getTime();
    let status: "On leave" | "Present" | "Absent" | "On timesheet" | "Not recorded" = "Not recorded";
    if (l?.status === "Approved") status = "On leave";
    else if (t && single) status = t.regularHours > 0 ? "Present" : "Absent";
    else if (t) status = "On timesheet";
    return {
      staffId: s.id,
      name: `${s.firstName} ${s.lastName}`,
      employeeNumber: s.employeeNumber,
      department: s.department,
      jobTitle: s.jobTitle,
      status,
      leaveType: l?.status === "Approved" ? l.type : null,
      leaveRange: l?.status === "Approved" ? `${dayString(l.startDate)} to ${dayString(l.endDate)}` : null,
      pendingLeave: l?.status === "Pending" ? l.type : null,
      entryId: t?.id ?? null,
      entryStatus: t?.status ?? null,
      singleDay: !!single,
      hours: t ? t.regularHours : null,
      overtime: t ? t.overtimeHours : null,
      recordedBy: t?.updatedById ? names.get(t.updatedById) ?? null : null,
    };
  });
  const wd = day.getUTCDay();
  return { date: dayString(day), weekend: wd === 0 || wd === 6, rows };
}

export async function recordStaffAttendance(input: { staffId: string; date: string; present: boolean; hours?: number; overtime?: number }): Promise<Result> {
  const actor = await getActor();
  try {
    await staffInTenant(actor.tenantId, input.staffId);
    const day = parseDay(input.date);
    if (!day) throw new UserError("Choose a valid date.");
    if (input.date > todayString()) throw new UserError("Attendance cannot be recorded for a future date.");
    const hours = input.present ? Number(input.hours ?? 8) : 0;
    const overtime = input.present ? Number(input.overtime ?? 0) : 0;
    if (!Number.isFinite(hours) || hours < 0 || hours > 24) throw new UserError("Hours must be between 0 and 24.");
    if (input.present && hours <= 0) throw new UserError("A present staff member needs more than 0 hours.");
    if (!Number.isFinite(overtime) || overtime < 0 || hours + overtime > 24) throw new UserError("Hours plus overtime cannot exceed 24.");
    const onLeave = await prisma.leaveRequest.findFirst({
      where: { tenantId: actor.tenantId, staffId: input.staffId, status: "Approved", startDate: { lte: day }, endDate: { gte: day } },
      select: { type: true },
    });
    if (onLeave) throw new UserError(`This staff member is on approved ${onLeave.type} leave on this date. Cancel the leave first.`);
    const existing = await prisma.timesheet.findFirst({
      where: { tenantId: actor.tenantId, staffId: input.staffId, periodStart: { lte: day }, periodEnd: { gte: day } },
    });
    if (existing) {
      if (existing.periodStart.getTime() !== existing.periodEnd.getTime())
        throw new UserError(`This date is covered by a timesheet (${dayString(existing.periodStart)} to ${dayString(existing.periodEnd)}). Edit it on Timesheets.`);
      if (existing.status !== "Draft" && existing.status !== "Rejected")
        throw new UserError(`This day's entry is ${existing.status.toLowerCase()} and can no longer be changed.`);
      await prisma.timesheet.updateMany({
        where: { id: existing.id, tenantId: actor.tenantId },
        data: { regularHours: hours, overtimeHours: overtime, status: "Draft", ...stampUpdate(actor) },
      });
      await audit(actor, "UPDATE", "Timesheet", existing.id, { attendance: input.present ? "Present" : "Absent", date: input.date, hours, overtime });
      return { ok: true, id: existing.id };
    }
    const row = await prisma.timesheet.create({
      data: {
        tenantId: actor.tenantId,
        ...stampCreate(actor),
        staffId: input.staffId,
        periodStart: day,
        periodEnd: day,
        regularHours: hours,
        overtimeHours: overtime,
        status: "Draft",
      },
    });
    await audit(actor, "CREATE", "Timesheet", row.id, { attendance: input.present ? "Present" : "Absent", staffId: input.staffId, date: input.date, hours, overtime });
    return { ok: true, id: row.id };
  } catch (e) {
    return fail(e, "record attendance");
  }
}
