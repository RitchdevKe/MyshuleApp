"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit, userNames, type Actor } from "@/lib/ownership";
import {
  PROGRAM_STATUSES,
  INTERNAL_PROVIDER,
  parseDay,
  dayString,
  todayString,
  certState,
} from "@/app/dashboard/human-resources/training/_lib/shared";

type Result = { ok: true; id?: string; message?: string } | { ok: false; error: string };
const TX = { maxWait: 15000, timeout: 30000 };

class UserError extends Error {}
function fail(e: unknown, what: string): Result {
  if (e instanceof UserError) return { ok: false, error: e.message };
  console.error(`training: ${what} failed`, e);
  return { ok: false, error: `Could not ${what}. Please try again.` };
}

const clean = (s: unknown, max = 200) => (typeof s === "string" ? s.trim().slice(0, max) : "");
const staffName = (s: { firstName: string; lastName: string }) => `${s.firstName} ${s.lastName}`;

async function activeStaff(tenantId: string) {
  return prisma.staff.findMany({
    where: { tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
    select: { id: true, firstName: true, lastName: true, employeeNumber: true, jobTitle: true, department: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

async function staffInTenant(tenantId: string, staffId: string, what = "a staff member") {
  if (!staffId) throw new UserError(`Choose ${what}.`);
  const s = await prisma.staff.findFirst({ where: { id: staffId, tenantId }, select: { id: true, firstName: true, lastName: true } });
  if (!s) throw new UserError("Staff member not found in this school.");
  return s;
}

/** Approved requests for the school's own programmes, keyed by programme title. */
async function enrolmentByTitle(tenantId: string) {
  const rows = await prisma.trainingRequest.groupBy({
    by: ["courseTitle"],
    where: { tenantId, provider: INTERNAL_PROVIDER, status: "Approved" },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.courseTitle, r._count._all]));
}

// ---------------------------------------------------------------------------
// Layout header
// ---------------------------------------------------------------------------

export async function getTrainingLayoutStats() {
  const actor = await getActor();
  const t = actor.tenantId;
  const [activePrograms, programs, pendingRequests, certs] = await Promise.all([
    prisma.trainingProgram.count({ where: { tenantId: t, status: "Active" } }),
    prisma.trainingProgram.findMany({ where: { tenantId: t, status: { notIn: ["Cancelled", "Completed"] } }, select: { title: true } }),
    prisma.trainingRequest.count({ where: { tenantId: t, status: "Pending" } }),
    prisma.certification.findMany({ where: { tenantId: t }, select: { status: true, expiryDate: true } }),
  ]);
  const titles = new Set(programs.map((p) => p.title));
  const enrolled = titles.size
    ? await prisma.trainingRequest.count({
        where: { tenantId: t, provider: INTERNAL_PROVIDER, status: "Approved", courseTitle: { in: Array.from(titles) } },
      })
    : 0;
  const today = todayString();
  const validCerts = certs.filter((c) => {
    const s = certState(c.status, c.expiryDate ? c.expiryDate.toISOString() : null, today);
    return s === "Active" || s === "Expiring soon";
  }).length;
  return { activePrograms, totalEnrolled: enrolled, pendingRequests, certificationsEarned: validCerts };
}

// ---------------------------------------------------------------------------
// Programmes
// ---------------------------------------------------------------------------

export async function getProgramsData() {
  const actor = await getActor();
  const [programs, staff, enrol] = await Promise.all([
    prisma.trainingProgram.findMany({
      where: { tenantId: actor.tenantId },
      include: { instructor: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    }),
    activeStaff(actor.tenantId),
    enrolmentByTitle(actor.tenantId),
  ]);
  const names = await userNames(actor.tenantId, programs.map((p) => p.createdById));
  return {
    programs: programs.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description ?? "",
      status: p.status,
      startDate: dayString(p.startDate),
      endDate: dayString(p.endDate),
      instructorId: p.instructorId ?? "",
      instructorName: p.instructor ? staffName(p.instructor) : "",
      enrolled: enrol.get(p.title) ?? 0,
      addedBy: (p.createdById && names.get(p.createdById)) || "",
    })),
    staff: staff.map((s) => ({ id: s.id, name: staffName(s), jobTitle: s.jobTitle, employeeNumber: s.employeeNumber })),
  };
}

export type ProgramInput = {
  title: string;
  description?: string;
  status: string;
  startDate: string;
  endDate: string;
  instructorId?: string;
};

async function validateProgram(actor: Actor, input: ProgramInput, id?: string) {
  const title = clean(input.title, 150);
  if (title.length < 3) throw new UserError("Programme title must be at least 3 characters.");
  if (!(PROGRAM_STATUSES as readonly string[]).includes(input.status)) throw new UserError("Choose a valid status.");
  const start = parseDay(input.startDate);
  const end = parseDay(input.endDate);
  if (!start) throw new UserError("Enter a valid start date.");
  if (!end) throw new UserError("Enter a valid end date.");
  if (end < start) throw new UserError("End date cannot be before the start date.");
  const instructorId = clean(input.instructorId, 64) || null;
  if (instructorId) await staffInTenant(actor.tenantId, instructorId, "an instructor");
  const dup = await prisma.trainingProgram.findFirst({
    where: { tenantId: actor.tenantId, title: { equals: title, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) },
    select: { id: true },
  });
  if (dup) throw new UserError("A programme with this title already exists.");
  return { title, description: clean(input.description, 2000) || null, status: input.status, startDate: start, endDate: end, instructorId };
}

export async function createProgram(input: ProgramInput): Promise<Result> {
  const actor = await getActor();
  try {
    const data = await validateProgram(actor, input);
    const row = await prisma.trainingProgram.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...data } });
    await audit(actor, "CREATE", "TrainingProgram", row.id, { title: row.title, status: row.status });
    return { ok: true, id: row.id };
  } catch (e) {
    return fail(e, "create the programme");
  }
}

export async function updateProgram(id: string, input: ProgramInput): Promise<Result> {
  const actor = await getActor();
  try {
    const old = await prisma.trainingProgram.findFirst({ where: { id, tenantId: actor.tenantId }, select: { title: true } });
    if (!old) throw new UserError("Programme not found.");
    const data = await validateProgram(actor, input, id);
    await prisma.$transaction(async (tx) => {
      const r = await tx.trainingProgram.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...data, ...stampUpdate(actor) } });
      if (r.count !== 1) throw new UserError("Programme not found.");
      // Requests for this programme are linked by title: keep them attached when it is renamed.
      if (old.title !== data.title) {
        await tx.trainingRequest.updateMany({
          where: { tenantId: actor.tenantId, provider: INTERNAL_PROVIDER, courseTitle: old.title },
          data: { courseTitle: data.title, ...stampUpdate(actor) },
        });
      }
    }, TX);
    await audit(actor, "UPDATE", "TrainingProgram", id, { title: data.title, status: data.status, ...(old.title !== data.title ? { renamedFrom: old.title } : {}) });
    return { ok: true, id };
  } catch (e) {
    return fail(e, "update the programme");
  }
}

export async function deleteProgram(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const p = await prisma.trainingProgram.findFirst({ where: { id, tenantId: actor.tenantId }, select: { title: true } });
    if (!p) throw new UserError("Programme not found.");
    const linked = await prisma.trainingRequest.count({
      where: { tenantId: actor.tenantId, provider: INTERNAL_PROVIDER, courseTitle: p.title, status: { in: ["Pending", "Approved"] } },
    });
    if (linked)
      throw new UserError(`${linked} staff request(s) or enrolment(s) are linked to this programme. Set its status to Cancelled instead, or decide those requests first.`);
    const r = await prisma.trainingProgram.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (r.count !== 1) throw new UserError("Programme not found.");
    await audit(actor, "DELETE", "TrainingProgram", id, { title: p.title });
    return { ok: true };
  } catch (e) {
    return fail(e, "delete the programme");
  }
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export async function getRequestsData() {
  const actor = await getActor();
  const [requests, staff, programs, me] = await Promise.all([
    prisma.trainingRequest.findMany({
      where: { tenantId: actor.tenantId },
      include: { staff: { select: { firstName: true, lastName: true, jobTitle: true, employeeNumber: true } } },
      orderBy: { createdAt: "desc" },
    }),
    activeStaff(actor.tenantId),
    prisma.trainingProgram.findMany({
      where: { tenantId: actor.tenantId, status: { in: ["Draft", "Upcoming", "Active"] } },
      select: { id: true, title: true, startDate: true, endDate: true, status: true },
      orderBy: { startDate: "asc" },
    }),
    prisma.staff.findFirst({ where: { tenantId: actor.tenantId, userId: actor.userId }, select: { id: true } }),
  ]);
  // The decision note (approval note / rejection or cancellation reason) lives in the audit trail
  // because TrainingRequest has no decision columns yet.
  const ids = requests.filter((r) => r.status !== "Pending").map((r) => r.id);
  const decisions = ids.length
    ? await prisma.auditLog.findMany({
        where: { tenantId: actor.tenantId, entityName: "TrainingRequest", entityId: { in: ids }, action: { in: ["APPROVE", "REJECT", "CANCEL"] } },
        orderBy: { createdAt: "desc" },
        select: { entityId: true, userId: true, createdAt: true, details: true },
      })
    : [];
  const lastDecision = new Map<string, (typeof decisions)[number]>();
  decisions.forEach((d) => d.entityId && !lastDecision.has(d.entityId) && lastDecision.set(d.entityId, d));
  const names = await userNames(actor.tenantId, [...requests.map((r) => r.createdById), ...decisions.map((d) => d.userId)]);
  return {
    myStaffId: me?.id ?? "",
    requests: requests.map((r) => {
      const d = lastDecision.get(r.id);
      const det = (d?.details ?? {}) as { reason?: string };
      return {
        id: r.id,
        staffId: r.staffId,
        staffName: staffName(r.staff),
        jobTitle: r.staff.jobTitle,
        employeeNumber: r.staff.employeeNumber,
        courseTitle: r.courseTitle,
        provider: r.provider ?? "",
        internal: r.provider === INTERNAL_PROVIDER,
        cost: r.cost,
        status: r.status,
        date: dayString(r.createdAt),
        addedBy: (r.createdById && names.get(r.createdById)) || "",
        decidedBy: d?.userId ? names.get(d.userId) ?? "" : r.status !== "Pending" && r.updatedById ? names.get(r.updatedById) ?? "" : "",
        decidedAt: d ? dayString(d.createdAt) : "",
        decisionNote: typeof det.reason === "string" ? det.reason : "",
      };
    }),
    staff: staff.map((s) => ({ id: s.id, name: staffName(s), jobTitle: s.jobTitle })),
    programs: programs.map((p) => ({ id: p.id, title: p.title, startDate: dayString(p.startDate), endDate: dayString(p.endDate), status: p.status })),
  };
}

export type RequestInput = {
  staffId: string;
  /** Set for one of the school's own programmes; otherwise courseTitle + provider describe an external course. */
  programId?: string;
  courseTitle?: string;
  provider?: string;
  cost: number | string;
};

async function validateRequest(actor: Actor, input: RequestInput, id?: string) {
  const staff = await staffInTenant(actor.tenantId, clean(input.staffId, 64));
  const cost = Number(input.cost);
  if (!Number.isFinite(cost) || cost < 0) throw new UserError("Cost must be 0 or more.");
  if (cost > 10_000_000) throw new UserError("Cost looks too large.");
  let courseTitle: string;
  let provider: string | null;
  if (input.programId) {
    const p = await prisma.trainingProgram.findFirst({ where: { id: input.programId, tenantId: actor.tenantId }, select: { title: true, status: true } });
    if (!p) throw new UserError("Programme not found.");
    if (p.status === "Completed" || p.status === "Cancelled") throw new UserError(`This programme is ${p.status.toLowerCase()}.`);
    courseTitle = p.title;
    provider = INTERNAL_PROVIDER;
  } else {
    courseTitle = clean(input.courseTitle, 150);
    if (courseTitle.length < 3) throw new UserError("Course title must be at least 3 characters.");
    provider = clean(input.provider, 150) || null;
    if (provider === INTERNAL_PROVIDER) throw new UserError("Pick the programme from the list for internal training.");
  }
  const dup = await prisma.trainingRequest.findFirst({
    where: { tenantId: actor.tenantId, staffId: staff.id, courseTitle, status: { in: ["Pending", "Approved"] }, ...(id ? { NOT: { id } } : {}) },
    select: { status: true },
  });
  if (dup) throw new UserError(`${staffName(staff)} already has a ${dup.status.toLowerCase()} request for "${courseTitle}".`);
  return { staffId: staff.id, courseTitle, provider, cost: Math.round(cost * 100) / 100, staff };
}

export async function applyTraining(input: RequestInput): Promise<Result> {
  const actor = await getActor();
  try {
    const { staff, ...data } = await validateRequest(actor, input);
    const row = await prisma.trainingRequest.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...data, status: "Pending" } });
    await audit(actor, "CREATE", "TrainingRequest", row.id, { staff: staffName(staff), course: data.courseTitle, cost: data.cost });
    return { ok: true, id: row.id };
  } catch (e) {
    return fail(e, "submit the request");
  }
}

export async function updateTrainingRequest(id: string, input: RequestInput): Promise<Result> {
  const actor = await getActor();
  try {
    const cur = await prisma.trainingRequest.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true } });
    if (!cur) throw new UserError("Request not found.");
    if (cur.status !== "Pending") throw new UserError(`Only pending requests can be edited (this one is ${cur.status.toLowerCase()}).`);
    const { staff, ...data } = await validateRequest(actor, input, id);
    const r = await prisma.trainingRequest.updateMany({ where: { id, tenantId: actor.tenantId, status: "Pending" }, data: { ...data, ...stampUpdate(actor) } });
    if (r.count !== 1) throw new UserError("This request was changed by someone else. Reload and try again.");
    await audit(actor, "UPDATE", "TrainingRequest", id, { staff: staffName(staff), course: data.courseTitle, cost: data.cost });
    return { ok: true, id };
  } catch (e) {
    return fail(e, "update the request");
  }
}

async function decide(id: string, from: string[], to: string, action: string, reason: string | undefined, needReason: boolean, what: string): Promise<Result> {
  const actor = await getActor();
  try {
    const note = clean(reason, 500);
    if (needReason && note.length < 3) throw new UserError("Please give a reason (at least 3 characters).");
    const req = await prisma.trainingRequest.findFirst({
      where: { id, tenantId: actor.tenantId },
      select: { status: true, courseTitle: true, provider: true, staff: { select: { firstName: true, lastName: true } } },
    });
    if (!req) throw new UserError("Request not found.");
    if (!from.includes(req.status)) throw new UserError(`This request is already ${req.status.toLowerCase()}.`);
    if (to === "Approved" && req.provider === INTERNAL_PROVIDER) {
      const p = await prisma.trainingProgram.findFirst({ where: { tenantId: actor.tenantId, title: req.courseTitle }, select: { status: true } });
      if (!p) throw new UserError("The programme for this request no longer exists.");
      if (p.status === "Completed" || p.status === "Cancelled") throw new UserError(`The programme is ${p.status.toLowerCase()}; it cannot take new enrolments.`);
    }
    const r = await prisma.trainingRequest.updateMany({
      where: { id, tenantId: actor.tenantId, status: req.status },
      data: { status: to, ...stampUpdate(actor) },
    });
    if (r.count !== 1) throw new UserError("This request was changed by someone else. Reload and try again.");
    await audit(actor, action, "TrainingRequest", id, {
      staff: staffName(req.staff),
      course: req.courseTitle,
      from: req.status,
      to,
      ...(note ? { reason: note } : {}),
    });
    const enrolMsg = req.provider === INTERNAL_PROVIDER && to === "Approved" ? ` ${staffName(req.staff)} is now enrolled in "${req.courseTitle}".` : "";
    return { ok: true, id, message: `Request ${to.toLowerCase()}.${enrolMsg}` };
  } catch (e) {
    return fail(e, what);
  }
}

export async function approveTrainingRequest(id: string, note?: string) {
  return decide(id, ["Pending"], "Approved", "APPROVE", note, false, "approve the request");
}
export async function rejectTrainingRequest(id: string, reason: string) {
  return decide(id, ["Pending"], "Rejected", "REJECT", reason, true, "reject the request");
}
/** Withdraws an approved request (removes the enrolment) - keeps the record. */
export async function cancelTrainingRequest(id: string, reason: string) {
  return decide(id, ["Approved"], "Cancelled", "CANCEL", reason, true, "cancel the request");
}

export async function deleteTrainingRequest(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const req = await prisma.trainingRequest.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true, courseTitle: true } });
    if (!req) throw new UserError("Request not found.");
    if (req.status === "Approved") throw new UserError("Approved requests cannot be deleted. Cancel the enrolment instead.");
    const r = await prisma.trainingRequest.deleteMany({ where: { id, tenantId: actor.tenantId, status: req.status } });
    if (r.count !== 1) throw new UserError("This request was changed by someone else. Reload and try again.");
    await audit(actor, "DELETE", "TrainingRequest", id, { course: req.courseTitle, status: req.status });
    return { ok: true };
  } catch (e) {
    return fail(e, "delete the request");
  }
}

// ---------------------------------------------------------------------------
// Certifications
// ---------------------------------------------------------------------------

export async function getCertificationsData() {
  const actor = await getActor();
  const [certs, staff] = await Promise.all([
    prisma.certification.findMany({
      where: { tenantId: actor.tenantId },
      include: { staff: { select: { firstName: true, lastName: true, employeeNumber: true, jobTitle: true } } },
      orderBy: [{ expiryDate: { sort: "asc", nulls: "last" } }, { issueDate: "desc" }],
    }),
    activeStaff(actor.tenantId),
  ]);
  // Keep the stored status in step with the expiry date (other reports read Certification.status).
  const today = todayString();
  const lapsed = certs.filter((c) => c.status === "Active" && c.expiryDate && dayString(c.expiryDate) < today).map((c) => c.id);
  if (lapsed.length) {
    await prisma.certification.updateMany({ where: { tenantId: actor.tenantId, id: { in: lapsed }, status: "Active" }, data: { status: "Expired", ...stampUpdate(actor) } });
    await audit(actor, "EXPIRE", "Certification", null, { ids: lapsed, reason: "expiry date passed" });
    certs.forEach((c) => lapsed.includes(c.id) && (c.status = "Expired"));
  }
  const names = await userNames(actor.tenantId, certs.map((c) => c.createdById));
  return {
    today,
    certifications: certs.map((c) => {
      const expiry = c.expiryDate ? dayString(c.expiryDate) : null;
      return {
        id: c.id,
        staffId: c.staffId,
        staffName: staffName(c.staff),
        employeeNumber: c.staff.employeeNumber,
        jobTitle: c.staff.jobTitle,
        name: c.name,
        issuer: c.issuer,
        issueDate: dayString(c.issueDate),
        expiryDate: expiry,
        status: c.status,
        state: certState(c.status, expiry, today),
        addedBy: (c.createdById && names.get(c.createdById)) || "",
      };
    }),
    staff: staff.map((s) => ({ id: s.id, name: staffName(s), jobTitle: s.jobTitle })),
  };
}

export type CertInput = {
  staffId: string;
  name: string;
  issuer: string;
  issueDate: string;
  expiryDate?: string;
  revoked?: boolean;
};

async function validateCert(actor: Actor, input: CertInput) {
  const staff = await staffInTenant(actor.tenantId, clean(input.staffId, 64));
  const name = clean(input.name, 150);
  if (name.length < 2) throw new UserError("Enter the certification name.");
  const issuer = clean(input.issuer, 150);
  if (issuer.length < 2) throw new UserError("Enter the issuing body.");
  const issueDate = parseDay(input.issueDate);
  if (!issueDate) throw new UserError("Enter a valid issue date.");
  if (dayString(issueDate) > todayString()) throw new UserError("Issue date cannot be in the future.");
  let expiryDate: Date | null = null;
  if (input.expiryDate) {
    expiryDate = parseDay(input.expiryDate);
    if (!expiryDate) throw new UserError("Enter a valid expiry date or leave it blank for no expiry.");
    if (expiryDate < issueDate) throw new UserError("Expiry date cannot be before the issue date.");
  }
  const status = input.revoked ? "Revoked" : expiryDate && dayString(expiryDate) < todayString() ? "Expired" : "Active";
  return { staff, data: { staffId: staff.id, name, issuer, issueDate, expiryDate, status } };
}

export async function createCertification(input: CertInput): Promise<Result> {
  const actor = await getActor();
  try {
    const { staff, data } = await validateCert(actor, input);
    const row = await prisma.certification.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...data } });
    await audit(actor, "CREATE", "Certification", row.id, { staff: staffName(staff), name: data.name, expiry: data.expiryDate ? dayString(data.expiryDate) : null });
    return { ok: true, id: row.id };
  } catch (e) {
    return fail(e, "save the certification");
  }
}

export async function updateCertification(id: string, input: CertInput): Promise<Result> {
  const actor = await getActor();
  try {
    const { staff, data } = await validateCert(actor, input);
    const r = await prisma.certification.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...data, ...stampUpdate(actor) } });
    if (r.count !== 1) throw new UserError("Certification not found.");
    await audit(actor, "UPDATE", "Certification", id, { staff: staffName(staff), name: data.name, status: data.status });
    return { ok: true, id };
  } catch (e) {
    return fail(e, "update the certification");
  }
}

export async function deleteCertification(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const c = await prisma.certification.findFirst({ where: { id, tenantId: actor.tenantId }, select: { name: true, staffId: true } });
    if (!c) throw new UserError("Certification not found.");
    const r = await prisma.certification.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (r.count !== 1) throw new UserError("Certification not found.");
    await audit(actor, "DELETE", "Certification", id, { name: c.name, staffId: c.staffId });
    return { ok: true };
  } catch (e) {
    return fail(e, "delete the certification");
  }
}
