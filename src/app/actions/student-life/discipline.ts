"use server";

import prisma from "@/lib/prisma";
import { IncidentStatus, SeverityLevel, type Prisma } from "@prisma/client";
import { getActor, stampCreate, stampUpdate, audit, userNames, type Actor } from "@/lib/ownership";

/*
 * Student Life > Discipline & Welfare.
 *   Cases          -> DisciplinaryIncident
 *   Counselling    -> WelfareSession (category = session type; notes are confidential)
 *   Interventions  -> WelfareSession with category "INTERVENTION" (plan fields kept as labelled lines in notes)
 * Every query is scoped to the signed-in school; every write is stamped and audited.
 */

const INTERVENTION = "INTERVENTION";
const SESSION_STATUS = ["OPEN", "IN_PROGRESS", "RESOLVED", "REFERRED"];
const INTERVENTION_STATUS = ["OPEN", "MONITORING", "RESOLVED"];

type FieldErrors = Record<string, string>;
type Fail = { success: false; error: string; fieldErrors?: FieldErrors };

function fail(error: string, fieldErrors?: FieldErrors): Fail {
  return { success: false, error, fieldErrors };
}


const str = (v: unknown) => String(v ?? "").trim();

function parseDay(v: unknown): Date | null {
  const s = str(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return isNaN(d.getTime()) ? null : d;
}

function startOfWeek(now = new Date()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const diff = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - diff);
  return d;
}

const studentSelect = {
  id: true,
  firstName: true,
  lastName: true,
  admissionNumber: true,
  enrollments: { select: { class: { select: { name: true } }, stream: { select: { name: true } } }, orderBy: { academicYear: { startDate: "desc" } }, take: 1 },
} satisfies Prisma.StudentSelect;

type StudentRow = Prisma.StudentGetPayload<{ select: typeof studentSelect }>;

function studentView(s: StudentRow | null) {
  if (!s) return null;
  const e = s.enrollments[0];
  return {
    id: s.id,
    name: `${s.firstName} ${s.lastName}`,
    admissionNumber: s.admissionNumber,
    className: e ? `${e.class.name}${e.stream?.name ? ` ${e.stream.name}` : ""}` : "",
  };
}

async function studentInSchool(actor: Actor, id: unknown) {
  const sid = str(id);
  if (!sid) return null;
  return prisma.student.findFirst({ where: { id: sid, tenantId: actor.tenantId }, select: { id: true, firstName: true, lastName: true } });
}

// ------------------------------------------------------------------
// Header stats + form data
// ------------------------------------------------------------------

export async function getDisciplineLayoutStats() {
  try {
    const actor = await getActor();
    const tenantId = actor.tenantId;
    const week = startOfWeek();
    const weekEnd = new Date(week.getTime() + 7 * 86400000);
    const [activeCases, resolvedCases, interventions, sessions] = await Promise.all([
      prisma.disciplinaryIncident.count({ where: { tenantId, status: "OPEN" } }),
      prisma.disciplinaryIncident.count({ where: { tenantId, status: "RESOLVED" } }),
      prisma.welfareSession.count({ where: { tenantId, category: INTERVENTION, status: { not: "RESOLVED" } } }),
      prisma.welfareSession.count({ where: { tenantId, category: { not: INTERVENTION }, sessionDate: { gte: week, lt: weekEnd } } }),
    ]);
    return { activeCases, resolvedCases, interventions, sessions };
  } catch (error) {
    console.error("getDisciplineLayoutStats error:", error);
    return null;
  }
}

export async function getDisciplineFormData() {
  try {
    const actor = await getActor();
    const [students, staff] = await Promise.all([
      prisma.student.findMany({
        where: { tenantId: actor.tenantId, status: "ACTIVE" },
        select: studentSelect,
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      }),
      prisma.staff.findMany({
        where: { tenantId: actor.tenantId, status: "ACTIVE" },
        select: { id: true, firstName: true, lastName: true, jobTitle: true, userId: true },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      }),
    ]);
    const me = staff.find((s) => s.userId === actor.userId);
    return {
      success: true as const,
      data: {
        students: students.map((s) => studentView(s)!),
        staff: staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, jobTitle: s.jobTitle })),
        myStaffId: me?.id ?? "",
        myName: actor.name,
      },
    };
  } catch (error) {
    console.error("getDisciplineFormData error:", error);
    return { success: false as const, error: "Could not load students and staff.", data: { students: [], staff: [], myStaffId: "", myName: "" } };
  }
}

// ------------------------------------------------------------------
// Cases (DisciplinaryIncident)
// ------------------------------------------------------------------

async function caseRows(actor: Actor, where: Prisma.DisciplinaryIncidentWhereInput = {}, take?: number) {
  const rows = await prisma.disciplinaryIncident.findMany({
    where: { tenantId: actor.tenantId, ...where },
    include: {
      student: { select: studentSelect },
      reportedBy: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: [{ incidentDate: "desc" }, { id: "desc" }],
    take,
  });
  const names = await userNames(actor.tenantId, rows.flatMap((r) => [r.createdById, r.updatedById]));
  return rows.map((r) => ({
    id: r.id,
    ref: `DC-${r.id.slice(0, 6).toUpperCase()}`,
    studentId: r.studentId,
    student: studentView(r.student),
    reportedById: r.reportedById,
    reportedBy: r.reportedBy ? `${r.reportedBy.firstName} ${r.reportedBy.lastName}` : "",
    incidentDate: r.incidentDate.toISOString(),
    severity: r.severity as string,
    description: r.description,
    actionTaken: r.actionTaken ?? "",
    status: r.status as string,
    addedBy: r.createdById ? names.get(r.createdById) ?? "" : "",
    updatedBy: r.updatedById ? names.get(r.updatedById) ?? "" : "",
  }));
}

export type CaseRow = Awaited<ReturnType<typeof caseRows>>[number];

export async function getDisciplineCases() {
  try {
    const actor = await getActor();
    return { success: true as const, data: await caseRows(actor) };
  } catch (error) {
    console.error("getDisciplineCases error:", error);
    return { success: false as const, error: "Could not load discipline cases.", data: [] as CaseRow[] };
  }
}

type CaseInput = {
  studentId: string;
  reportedById: string;
  incidentDate: string;
  severity: string;
  description: string;
  actionTaken?: string;
  status?: string;
};

async function validateCase(actor: Actor, data: CaseInput) {
  const fe: FieldErrors = {};
  const student = await studentInSchool(actor, data?.studentId);
  if (!student) fe.studentId = "Select a student from this school.";
  const reporterId = str(data?.reportedById);
  const reporter = reporterId
    ? await prisma.staff.findFirst({ where: { id: reporterId, tenantId: actor.tenantId }, select: { id: true } })
    : null;
  if (!reporter) fe.reportedById = "Select the staff member who reported it.";
  const date = parseDay(data?.incidentDate);
  if (!date) fe.incidentDate = "Enter a valid incident date.";
  else if (date.getTime() > Date.now() + 86400000) fe.incidentDate = "The incident date cannot be in the future.";
  const severity = str(data?.severity).toUpperCase();
  if (!(Object.values(SeverityLevel) as string[]).includes(severity)) fe.severity = "Select a severity.";
  const description = str(data?.description);
  if (description.length < 5) fe.description = "Describe the incident (at least 5 characters).";
  else if (description.length > 2000) fe.description = "Keep the description under 2000 characters.";
  const actionTaken = str(data?.actionTaken);
  if (actionTaken.length > 2000) fe.actionTaken = "Keep this under 2000 characters.";
  const status = str(data?.status || "OPEN").toUpperCase();
  if (!(Object.values(IncidentStatus) as string[]).includes(status)) fe.status = "Select a status.";
  if (Object.keys(fe).length) return { fe };
  return {
    fields: {
      studentId: student!.id,
      reportedById: reporter!.id,
      incidentDate: date!,
      severity: severity as SeverityLevel,
      description,
      actionTaken: actionTaken || null,
      status: status as IncidentStatus,
    },
    studentName: `${student!.firstName} ${student!.lastName}`,
  };
}

export async function createDisciplineCase(data: CaseInput) {
  try {
    const actor = await getActor();
    const v = await validateCase(actor, data);
    if (v.fe) return fail("Please fix the highlighted fields.", v.fe);
    const row = await prisma.disciplinaryIncident.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), ...v.fields! },
    });
    await audit(actor, "CREATE", "DisciplinaryIncident", row.id, { student: v.studentName, severity: row.severity, status: row.status });
    const [created] = await caseRows(actor, { id: row.id });
    return { success: true as const, data: created };
  } catch (error) {
    console.error("createDisciplineCase error:", error);
    return fail("Could not save the case. Please try again.");
  }
}

export async function updateDisciplineCase(id: string, data: CaseInput) {
  try {
    const actor = await getActor();
    const v = await validateCase(actor, data);
    if (v.fe) return fail("Please fix the highlighted fields.", v.fe);
    const res = await prisma.disciplinaryIncident.updateMany({
      where: { id: str(id), tenantId: actor.tenantId },
      data: { ...v.fields!, ...stampUpdate(actor) },
    });
    if (res.count === 0) return fail("This case no longer exists.");
    await audit(actor, "UPDATE", "DisciplinaryIncident", id, { student: v.studentName, severity: v.fields!.severity, status: v.fields!.status });
    const [updated] = await caseRows(actor, { id });
    return { success: true as const, data: updated };
  } catch (error) {
    console.error("updateDisciplineCase error:", error);
    return fail("Could not update the case. Please try again.");
  }
}

/** Close (RESOLVED) or reopen (OPEN) a case, optionally recording the action taken. */
export async function setDisciplineCaseStatus(id: string, status: string, actionTaken?: string) {
  try {
    const actor = await getActor();
    const s = str(status).toUpperCase();
    if (s !== "OPEN" && s !== "RESOLVED") return fail("Unknown status.");
    const note = str(actionTaken);
    if (s === "RESOLVED") {
      const existing = await prisma.disciplinaryIncident.findFirst({ where: { id: str(id), tenantId: actor.tenantId }, select: { actionTaken: true } });
      if (!existing) return fail("This case no longer exists.");
      if (!note && !existing.actionTaken) return fail("Record the action taken before closing the case.", { actionTaken: "Required to close the case." });
    }
    const res = await prisma.disciplinaryIncident.updateMany({
      where: { id: str(id), tenantId: actor.tenantId },
      data: { status: s as IncidentStatus, ...(note ? { actionTaken: note } : {}), ...stampUpdate(actor) },
    });
    if (res.count === 0) return fail("This case no longer exists.");
    await audit(actor, s === "RESOLVED" ? "CLOSE" : "REOPEN", "DisciplinaryIncident", id, { status: s });
    const [updated] = await caseRows(actor, { id });
    return { success: true as const, data: updated };
  } catch (error) {
    console.error("setDisciplineCaseStatus error:", error);
    return fail("Could not change the case status.");
  }
}

export async function deleteDisciplineCase(id: string) {
  try {
    const actor = await getActor();
    const existing = await prisma.disciplinaryIncident.findFirst({
      where: { id: str(id), tenantId: actor.tenantId },
      select: { id: true, severity: true, student: { select: { firstName: true, lastName: true } } },
    });
    if (!existing) return fail("This case no longer exists.");
    await prisma.disciplinaryIncident.deleteMany({ where: { id: existing.id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "DisciplinaryIncident", existing.id, {
      student: `${existing.student.firstName} ${existing.student.lastName}`,
      severity: existing.severity,
    });
    return { success: true as const };
  } catch (error) {
    console.error("deleteDisciplineCase error:", error);
    return fail("Could not delete the case.");
  }
}

// ------------------------------------------------------------------
// Counselling (WelfareSession, category != INTERVENTION)
// Notes are confidential: list queries never return them; getCounsellingNotes returns
// one session's notes and writes a VIEW_NOTES audit entry.
// ------------------------------------------------------------------

async function sessionRows(actor: Actor, where: Prisma.WelfareSessionWhereInput = {}, take?: number) {
  const rows = await prisma.welfareSession.findMany({
    where: { tenantId: actor.tenantId, category: { not: INTERVENTION }, ...where },
    select: {
      id: true, studentId: true, sessionDate: true, counselor: true, category: true, status: true,
      createdById: true, notes: true,
      student: { select: studentSelect },
    },
    orderBy: { sessionDate: "desc" },
    take,
  });
  const names = await userNames(actor.tenantId, rows.map((r) => r.createdById));
  return rows.map((r) => ({
    id: r.id,
    studentId: r.studentId,
    student: studentView(r.student),
    sessionDate: r.sessionDate.toISOString(),
    counselor: r.counselor,
    category: r.category,
    status: r.status,
    hasNotes: !!r.notes?.trim(),
    addedBy: r.createdById ? names.get(r.createdById) ?? "" : "",
  }));
}

export type SessionRow = Awaited<ReturnType<typeof sessionRows>>[number];

export async function getCounsellingSessions() {
  try {
    const actor = await getActor();
    return { success: true as const, data: await sessionRows(actor) };
  } catch (error) {
    console.error("getCounsellingSessions error:", error);
    return { success: false as const, error: "Could not load counselling sessions.", data: [] as SessionRow[] };
  }
}

export async function getCounsellingNotes(id: string) {
  try {
    const actor = await getActor();
    const row = await prisma.welfareSession.findFirst({
      where: { id: str(id), tenantId: actor.tenantId, category: { not: INTERVENTION } },
      select: { id: true, notes: true, student: { select: { firstName: true, lastName: true } } },
    });
    if (!row) return fail("This session no longer exists.");
    await audit(actor, "VIEW_NOTES", "WelfareSession", row.id, { student: `${row.student.firstName} ${row.student.lastName}` });
    return { success: true as const, notes: row.notes ?? "" };
  } catch (error) {
    console.error("getCounsellingNotes error:", error);
    return fail("Could not open the notes.");
  }
}

/** Who opened, created, changed or deleted counselling records recently (from the audit log). */
export async function getCounsellingAccessLog(limit = 8) {
  try {
    const actor = await getActor();
    const logs = await prisma.auditLog.findMany({
      where: { tenantId: actor.tenantId, entityName: "WelfareSession", action: { in: ["VIEW_NOTES", "CREATE", "UPDATE", "DELETE"] } },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(limit, 1), 50) * 3,
      select: { id: true, action: true, userId: true, createdAt: true, details: true },
    });
    const names = await userNames(actor.tenantId, logs.map((l) => l.userId));
    return logs.map((l) => {
      const d = (l.details ?? {}) as Record<string, unknown>;
      return {
        id: l.id,
        action: l.action,
        user: l.userId ? names.get(l.userId) ?? "Unknown user" : "System",
        student: typeof d.student === "string" ? d.student : "",
        kind: typeof d.kind === "string" ? d.kind : "counselling",
        at: l.createdAt.toISOString(),
      };
    }).filter((l) => l.kind !== "intervention").slice(0, limit);
  } catch (error) {
    console.error("getCounsellingAccessLog error:", error);
    return [];
  }
}

type SessionInput = { studentId: string; sessionDate: string; counselor: string; category: string; status: string; notes?: string };

export async function saveCounsellingSession(id: string | null, data: SessionInput) {
  try {
    const actor = await getActor();
    const fe: FieldErrors = {};
    const student = await studentInSchool(actor, data?.studentId);
    if (!student) fe.studentId = "Select a student from this school.";
    const when = new Date(str(data?.sessionDate));
    if (!str(data?.sessionDate) || isNaN(when.getTime())) fe.sessionDate = "Enter the session date and time.";
    const counselor = str(data?.counselor);
    if (counselor.length < 2) fe.counselor = "Select or enter the counsellor.";
    const category = str(data?.category);
    if (!category || category.toUpperCase() === INTERVENTION) fe.category = "Select a session type.";
    const status = str(data?.status || "OPEN").toUpperCase();
    if (!SESSION_STATUS.includes(status)) fe.status = "Select a status.";
    const notes = typeof data?.notes === "string" ? data.notes.trim() : undefined;
    if (notes && notes.length > 5000) fe.notes = "Keep notes under 5000 characters.";
    if (Object.keys(fe).length) return fail("Please fix the highlighted fields.", fe);

    const fields = { studentId: student!.id, sessionDate: when, counselor, category, status };
    const studentName = `${student!.firstName} ${student!.lastName}`;
    let rowId: string;
    if (id) {
      // notes === undefined means "leave notes unchanged" (they were never loaded on the client)
      const res = await prisma.welfareSession.updateMany({
        where: { id: str(id), tenantId: actor.tenantId, category: { not: INTERVENTION } },
        data: { ...fields, ...(notes !== undefined ? { notes: notes || null } : {}), ...stampUpdate(actor) },
      });
      if (res.count === 0) return fail("This session no longer exists.");
      rowId = str(id);
      await audit(actor, "UPDATE", "WelfareSession", rowId, { student: studentName, category, status, notesChanged: notes !== undefined });
    } else {
      const row = await prisma.welfareSession.create({
        data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields, notes: notes || null },
      });
      rowId = row.id;
      await audit(actor, "CREATE", "WelfareSession", rowId, { student: studentName, category, status });
    }
    const [saved] = await sessionRows(actor, { id: rowId });
    return { success: true as const, data: saved };
  } catch (error) {
    console.error("saveCounsellingSession error:", error);
    return fail("Could not save the session. Please try again.");
  }
}

export async function deleteCounsellingSession(id: string) {
  try {
    const actor = await getActor();
    const row = await prisma.welfareSession.findFirst({
      where: { id: str(id), tenantId: actor.tenantId, category: { not: INTERVENTION } },
      select: { id: true, category: true, student: { select: { firstName: true, lastName: true } } },
    });
    if (!row) return fail("This session no longer exists.");
    await prisma.welfareSession.deleteMany({ where: { id: row.id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "WelfareSession", row.id, { student: `${row.student.firstName} ${row.student.lastName}`, category: row.category });
    return { success: true as const };
  } catch (error) {
    console.error("deleteCounsellingSession error:", error);
    return fail("Could not delete the session.");
  }
}

// ------------------------------------------------------------------
// Interventions (WelfareSession, category = INTERVENTION)
// notes hold the plan as labelled lines: "Issue: ...", "Goal: ...", "Action: ...", "Progress: 60"
// ------------------------------------------------------------------

function oneLine(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

function planToNotes(p: { issue: string; goal: string; action: string; progress: number }) {
  return `Issue: ${oneLine(p.issue)}\nGoal: ${oneLine(p.goal)}\nAction: ${oneLine(p.action)}\nProgress: ${p.progress}`;
}

function notesToPlan(notes: string | null) {
  const get = (k: string) => (notes ?? "").match(new RegExp(`^${k}:\\s*(.*)$`, "mi"))?.[1]?.trim() ?? "";
  const progress = Math.min(100, Math.max(0, parseInt(get("Progress"), 10) || 0));
  const issue = get("Issue") || (notes && !/^(Issue|Goal|Action|Progress):/mi.test(notes) ? notes.trim() : "");
  return { issue, goal: get("Goal"), action: get("Action"), progress };
}

async function interventionRows(actor: Actor, where: Prisma.WelfareSessionWhereInput = {}) {
  const rows = await prisma.welfareSession.findMany({
    where: { tenantId: actor.tenantId, category: INTERVENTION, ...where },
    select: { id: true, studentId: true, sessionDate: true, counselor: true, status: true, notes: true, createdById: true, student: { select: studentSelect } },
    orderBy: [{ sessionDate: "asc" }],
  });
  const names = await userNames(actor.tenantId, rows.map((r) => r.createdById));
  return rows.map((r) => ({
    id: r.id,
    studentId: r.studentId,
    student: studentView(r.student),
    nextReview: r.sessionDate.toISOString(),
    staff: r.counselor,
    status: r.status,
    ...notesToPlan(r.notes),
    addedBy: r.createdById ? names.get(r.createdById) ?? "" : "",
  }));
}

export type InterventionRow = Awaited<ReturnType<typeof interventionRows>>[number];

export async function getInterventions() {
  try {
    const actor = await getActor();
    return { success: true as const, data: await interventionRows(actor) };
  } catch (error) {
    console.error("getInterventions error:", error);
    return { success: false as const, error: "Could not load interventions.", data: [] as InterventionRow[] };
  }
}

type InterventionInput = { studentId: string; issue: string; goal: string; action: string; staff: string; status: string; progress: number | string; nextReview: string };

export async function saveIntervention(id: string | null, data: InterventionInput) {
  try {
    const actor = await getActor();
    const fe: FieldErrors = {};
    const student = await studentInSchool(actor, data?.studentId);
    if (!student) fe.studentId = "Select a student from this school.";
    const issue = str(data?.issue);
    if (issue.length < 3) fe.issue = "Describe the concern.";
    const goal = str(data?.goal);
    if (goal.length < 3) fe.goal = "State the goal of the plan.";
    const action = str(data?.action);
    if (!action) fe.action = "Select the support action.";
    const staff = str(data?.staff);
    if (staff.length < 2) fe.staff = "Select the responsible staff member.";
    const status = str(data?.status || "OPEN").toUpperCase();
    if (!INTERVENTION_STATUS.includes(status)) fe.status = "Select a status.";
    const progress = Number(data?.progress);
    if (!Number.isFinite(progress) || progress < 0 || progress > 100) fe.progress = "Progress must be between 0 and 100.";
    const review = parseDay(data?.nextReview);
    if (!review) fe.nextReview = "Enter the next review date.";
    if ([issue, goal, action].some((x) => x.length > 500)) fe.issue = fe.issue || "Keep each field under 500 characters.";
    if (Object.keys(fe).length) return fail("Please fix the highlighted fields.", fe);

    const fields = {
      studentId: student!.id,
      sessionDate: review!,
      counselor: staff,
      category: INTERVENTION,
      status,
      notes: planToNotes({ issue, goal, action, progress: Math.round(progress) }),
    };
    const details = { kind: "intervention", student: `${student!.firstName} ${student!.lastName}`, status, progress: Math.round(progress) };
    let rowId: string;
    if (id) {
      const res = await prisma.welfareSession.updateMany({
        where: { id: str(id), tenantId: actor.tenantId, category: INTERVENTION },
        data: { ...fields, ...stampUpdate(actor) },
      });
      if (res.count === 0) return fail("This intervention no longer exists.");
      rowId = str(id);
      await audit(actor, "UPDATE", "WelfareSession", rowId, details);
    } else {
      const row = await prisma.welfareSession.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
      rowId = row.id;
      await audit(actor, "CREATE", "WelfareSession", rowId, details);
    }
    const [saved] = await interventionRows(actor, { id: rowId });
    return { success: true as const, data: saved };
  } catch (error) {
    console.error("saveIntervention error:", error);
    return fail("Could not save the intervention. Please try again.");
  }
}

export async function deleteIntervention(id: string) {
  try {
    const actor = await getActor();
    const row = await prisma.welfareSession.findFirst({
      where: { id: str(id), tenantId: actor.tenantId, category: INTERVENTION },
      select: { id: true, student: { select: { firstName: true, lastName: true } } },
    });
    if (!row) return fail("This intervention no longer exists.");
    await prisma.welfareSession.deleteMany({ where: { id: row.id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "WelfareSession", row.id, { kind: "intervention", student: `${row.student.firstName} ${row.student.lastName}` });
    return { success: true as const };
  } catch (error) {
    console.error("deleteIntervention error:", error);
    return fail("Could not delete the intervention.");
  }
}

// ------------------------------------------------------------------
// Overview
// ------------------------------------------------------------------

export async function getDisciplineOverview() {
  const empty = { kpis: { open: 0, newThisWeek: 0, resolved: 0, seriousOpen: 0 }, recentCases: [] as CaseRow[], upcomingSessions: [] as SessionRow[], interventions: [] as InterventionRow[] };
  try {
    const actor = await getActor();
    const tenantId = actor.tenantId;
    const week = startOfWeek();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [open, newThisWeek, resolved, seriousOpen, recentCases, upcomingSessions, interventions] = await Promise.all([
      prisma.disciplinaryIncident.count({ where: { tenantId, status: "OPEN" } }),
      prisma.disciplinaryIncident.count({ where: { tenantId, incidentDate: { gte: week } } }),
      prisma.disciplinaryIncident.count({ where: { tenantId, status: "RESOLVED" } }),
      prisma.disciplinaryIncident.count({ where: { tenantId, status: "OPEN", severity: "SEVERE" } }),
      caseRows(actor, {}, 5),
      sessionRows(actor, { status: { in: ["OPEN", "IN_PROGRESS"] } }, 20),
      interventionRows(actor, { status: { not: "RESOLVED" } }),
    ]);
    // Soonest first, but keep overdue open sessions visible at the top.
    upcomingSessions.sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));
    return { kpis: { open, newThisWeek, resolved, seriousOpen }, recentCases, upcomingSessions: upcomingSessions.slice(0, 5), interventions: interventions.slice(0, 5) };
  } catch (error) {
    console.error("getDisciplineOverview error:", error);
    return empty;
  }
}

// ------------------------------------------------------------------
// Reports
// ------------------------------------------------------------------

export async function getDisciplineReport(range: string) {
  try {
    const actor = await getActor();
    const tenantId = actor.tenantId;
    const terms = await prisma.academicTerm.findMany({
      where: { tenantId },
      select: { id: true, name: true, startDate: true, endDate: true, isActiveTerm: true, academicYear: { select: { name: true } } },
      orderBy: { startDate: "desc" },
    });
    const now = new Date();
    let from: Date | null = null;
    let to: Date | null = null;
    let label = "All time";
    const key = str(range) || "all";
    if (key === "30d") {
      from = new Date(now.getTime() - 30 * 86400000);
      label = "Last 30 days";
    } else if (key === "year") {
      from = new Date(now.getFullYear(), 0, 1);
      label = `Calendar year ${now.getFullYear()}`;
    } else if (key.startsWith("term:")) {
      const t = terms.find((x) => x.id === key.slice(5));
      if (t) {
        from = t.startDate;
        to = new Date(t.endDate.getTime() + 86400000);
        label = `${t.name}${t.academicYear?.name ? ` (${t.academicYear.name})` : ""}`;
      }
    }
    const dateWhere = from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } : undefined;

    const [incidents, sessions, interventions] = await Promise.all([
      caseRows(actor, dateWhere ? { incidentDate: dateWhere } : {}),
      prisma.welfareSession.findMany({
        where: { tenantId, category: { not: INTERVENTION }, ...(dateWhere ? { sessionDate: dateWhere } : {}) },
        select: { category: true, status: true, studentId: true },
      }),
      interventionRows(actor),
    ]);

    const bySeverity = { MINOR: 0, MODERATE: 0, SEVERE: 0 } as Record<string, number>;
    incidents.forEach((i) => (bySeverity[i.severity] = (bySeverity[i.severity] ?? 0) + 1));

    // Monthly trend: last 6 months ending at the range end (or now).
    const end = to ? new Date(to.getTime() - 1) : now;
    const months: { key: string; label: string; count: number }[] = [];
    for (let k = 5; k >= 0; k--) {
      const d = new Date(end.getFullYear(), end.getMonth() - k, 1);
      months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleString("en-GB", { month: "short" }), count: 0 });
    }
    incidents.forEach((i) => {
      const d = new Date(i.incidentDate);
      const m = months.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`);
      if (m) m.count++;
    });

    // Watchlist: students with 2+ incidents or an open severe case in the range.
    const perStudent = new Map<string, { student: CaseRow["student"]; total: number; open: number; severe: number; last: string }>();
    incidents.forEach((i) => {
      const e = perStudent.get(i.studentId) ?? { student: i.student, total: 0, open: 0, severe: 0, last: i.incidentDate };
      e.total++;
      if (i.status === "OPEN") e.open++;
      if (i.severity === "SEVERE") e.severe++;
      if (i.incidentDate > e.last) e.last = i.incidentDate;
      perStudent.set(i.studentId, e);
    });
    const interventionStudents = new Set(interventions.filter((x) => x.status !== "RESOLVED").map((x) => x.studentId));
    const watchlist = Array.from(perStudent.entries())
      .filter(([, e]) => e.total >= 2 || (e.severe > 0 && e.open > 0))
      .map(([sid, e]) => ({ ...e, studentId: sid, hasIntervention: interventionStudents.has(sid) }))
      .sort((a, b) => b.severe - a.severe || b.total - a.total);

    const countBy = (arr: { [k: string]: any }[], k: string) => {
      const m: Record<string, number> = {};
      arr.forEach((x) => (m[x[k]] = (m[x[k]] ?? 0) + 1));
      return m;
    };

    return {
      success: true as const,
      label,
      terms: terms.map((t) => ({ id: t.id, name: `${t.name}${t.academicYear?.name ? ` (${t.academicYear.name})` : ""}`, active: t.isActiveTerm })),
      incidents: {
        total: incidents.length,
        resolved: incidents.filter((i) => i.status === "RESOLVED").length,
        open: incidents.filter((i) => i.status === "OPEN").length,
        bySeverity,
        months,
        rows: incidents,
      },
      watchlist,
      interventions: {
        total: interventions.length,
        byStatus: countBy(interventions, "status"),
        avgProgress: interventions.length ? Math.round(interventions.reduce((a, x) => a + x.progress, 0) / interventions.length) : 0,
        rows: interventions,
      },
      counselling: {
        total: sessions.length,
        students: new Set(sessions.map((s) => s.studentId)).size,
        byCategory: countBy(sessions, "category"),
        byStatus: countBy(sessions, "status"),
      },
    };
  } catch (error) {
    console.error("getDisciplineReport error:", error);
    return { success: false as const, error: "Could not build the report." };
  }
}
