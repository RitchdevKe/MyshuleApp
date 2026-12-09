"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

/**
 * Staff grievances. Flow: Open -> (assign) Investigating -> (resolve with a resolution note) Resolved; Resolved -> reopen.
 * The Grievance table has no assignee / resolution columns yet, so assignment and resolution notes are kept in the
 * AuditLog (actions ASSIGN / RESOLVE / REOPEN) and read back by the page.
 * Confidentiality: anonymous grievances never store or log the reporter, and cannot be de-anonymised later.
 */
type Result<T = undefined> = { success: true; data?: T } | { success: false; error: string; fieldErrors?: Record<string, string> };

const CATEGORIES = ["Workplace Safety", "Harassment", "Discrimination", "Compensation", "Management", "Working Conditions", "Workload", "Other"];
const SEVERITIES = ["Low", "Medium", "High"];

type Input = { isAnonymous?: boolean; staffId?: string | null; subject?: string; category?: string; severity?: string };

function validate(input: Input) {
  const fieldErrors: Record<string, string> = {};
  const subject = (input.subject ?? "").trim();
  if (subject.length < 5) fieldErrors.subject = "Describe the grievance (at least 5 characters).";
  if (subject.length > 500) fieldErrors.subject = "Keep the description under 500 characters.";
  if (!CATEGORIES.includes(input.category ?? "")) fieldErrors.category = "Choose a category.";
  if (!SEVERITIES.includes(input.severity ?? "")) fieldErrors.severity = "Choose a severity.";
  return { subject, category: input.category!, severity: input.severity!, fieldErrors };
}

export async function createGrievance(input: Input): Promise<Result<{ id: string; createdAt: string }>> {
  try {
    const actor = await getActor();
    const v = validate(input);
    const anonymous = !!input.isAnonymous;
    if (!anonymous && !input.staffId) v.fieldErrors.staffId = "Choose the staff member raising it, or mark it anonymous.";
    if (Object.keys(v.fieldErrors).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: v.fieldErrors };
    let staffId: string | null = null;
    if (!anonymous) {
      const staff = await prisma.staff.findFirst({ where: { id: input.staffId!, tenantId: actor.tenantId }, select: { id: true } });
      if (!staff) return { success: false, error: "That staff member was not found in this school.", fieldErrors: { staffId: "Not found." } };
      staffId = staff.id;
    }
    const row = await prisma.grievance.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), staffId, isAnonymous: anonymous, subject: v.subject, category: v.category, severity: v.severity, status: "Open" },
    });
    await audit(actor, "CREATE", "Grievance", row.id, { category: v.category, severity: v.severity, anonymous });
    return { success: true, data: { id: row.id, createdAt: row.createdAt.toISOString() } };
  } catch (e) {
    console.error("createGrievance", e);
    return { success: false, error: "Could not log the grievance. Please try again." };
  }
}

export async function updateGrievance(id: string, input: Input): Promise<Result> {
  try {
    const actor = await getActor();
    const v = validate(input);
    if (Object.keys(v.fieldErrors).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: v.fieldErrors };
    const row = await prisma.grievance.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true, isAnonymous: true } });
    if (!row) return { success: false, error: "Grievance not found." };
    if (row.status === "Resolved") return { success: false, error: "Resolved grievances are locked. Reopen it first to make changes." };
    // An anonymous grievance stays anonymous; a named one may be made anonymous (reporter removed).
    const makeAnonymous = !row.isAnonymous && !!input.isAnonymous;
    await prisma.grievance.updateMany({
      where: { id, tenantId: actor.tenantId },
      data: { subject: v.subject, category: v.category, severity: v.severity, ...(makeAnonymous ? { isAnonymous: true, staffId: null } : {}), ...stampUpdate(actor) },
    });
    await audit(actor, "UPDATE", "Grievance", id, { category: v.category, severity: v.severity, ...(makeAnonymous ? { madeAnonymous: true } : {}) });
    return { success: true };
  } catch (e) {
    console.error("updateGrievance", e);
    return { success: false, error: "Could not update the grievance. Please try again." };
  }
}

export async function assignGrievance(id: string, assigneeId: string): Promise<Result<{ assigneeName: string }>> {
  try {
    const actor = await getActor();
    if (!assigneeId) return { success: false, error: "Choose who will investigate." };
    const [row, assignee] = await Promise.all([
      prisma.grievance.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true, staffId: true } }),
      prisma.staff.findFirst({ where: { id: assigneeId, tenantId: actor.tenantId }, select: { id: true, firstName: true, lastName: true } }),
    ]);
    if (!row) return { success: false, error: "Grievance not found." };
    if (!assignee) return { success: false, error: "That staff member was not found in this school." };
    if (row.status === "Resolved") return { success: false, error: "This grievance is resolved. Reopen it before reassigning." };
    if (row.staffId && row.staffId === assignee.id) return { success: false, error: "The person who raised the grievance cannot investigate it." };
    await prisma.grievance.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "Investigating", ...stampUpdate(actor) } });
    const assigneeName = `${assignee.firstName} ${assignee.lastName}`;
    await audit(actor, "ASSIGN", "Grievance", id, { assigneeId: assignee.id, assigneeName, from: row.status });
    return { success: true, data: { assigneeName } };
  } catch (e) {
    console.error("assignGrievance", e);
    return { success: false, error: "Could not assign the grievance. Please try again." };
  }
}

export async function resolveGrievance(id: string, resolution: string): Promise<Result> {
  try {
    const actor = await getActor();
    const note = (resolution ?? "").trim();
    if (note.length < 10) return { success: false, error: "Write a resolution note (at least 10 characters) saying how it was resolved." };
    const row = await prisma.grievance.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true } });
    if (!row) return { success: false, error: "Grievance not found." };
    if (row.status === "Resolved") return { success: false, error: "This grievance is already resolved." };
    await prisma.grievance.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "Resolved", ...stampUpdate(actor) } });
    await audit(actor, "RESOLVE", "Grievance", id, { resolution: note, from: row.status });
    return { success: true };
  } catch (e) {
    console.error("resolveGrievance", e);
    return { success: false, error: "Could not resolve the grievance. Please try again." };
  }
}

export async function reopenGrievance(id: string, reason: string): Promise<Result<{ status: string }>> {
  try {
    const actor = await getActor();
    const why = (reason ?? "").trim();
    if (why.length < 5) return { success: false, error: "Give a reason for reopening (at least 5 characters)." };
    const row = await prisma.grievance.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true } });
    if (!row) return { success: false, error: "Grievance not found." };
    if (row.status !== "Resolved") return { success: false, error: "Only resolved grievances can be reopened." };
    const assigned = await prisma.auditLog.findFirst({ where: { tenantId: actor.tenantId, entityName: "Grievance", entityId: id, action: "ASSIGN" }, select: { id: true } });
    const status = assigned ? "Investigating" : "Open";
    await prisma.grievance.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status, ...stampUpdate(actor) } });
    await audit(actor, "REOPEN", "Grievance", id, { reason: why, to: status });
    return { success: true, data: { status } };
  } catch (e) {
    console.error("reopenGrievance", e);
    return { success: false, error: "Could not reopen the grievance. Please try again." };
  }
}

export async function deleteGrievance(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const row = await prisma.grievance.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true, category: true } });
    if (!row) return { success: false, error: "Grievance not found." };
    if (row.status !== "Open") return { success: false, error: "Only Open grievances logged in error can be deleted. Resolve it instead." };
    await prisma.grievance.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Grievance", id, { category: row.category });
    return { success: true };
  } catch (e) {
    console.error("deleteGrievance", e);
    return { success: false, error: "Could not delete the grievance. Please try again." };
  }
}
