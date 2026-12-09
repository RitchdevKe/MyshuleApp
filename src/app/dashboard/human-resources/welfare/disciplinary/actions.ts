"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

/**
 * Staff disciplinary actions (HR). Uses the DisciplinaryAction table only;
 * student discipline lives in DisciplinaryIncident (Student Life) and is not touched here.
 *
 * Status flow: Active -> Served | Expired | Appealed | Withdrawn; Appealed -> Active | Served | Withdrawn;
 * any closed status -> Active (reopen). Every status change needs a reason, kept in the AuditLog.
 */
type Result<T = undefined> = { success: true; data?: T } | { success: false; error: string; fieldErrors?: Record<string, string> };

const SANCTIONS = ["Verbal Warning", "Written Warning", "Final Written Warning", "Suspension (1 Day)", "Suspension (3 Days)", "Suspension (1 Week)", "Demotion", "Termination"];
const TRANSITIONS: Record<string, string[]> = {
  Active: ["Served", "Expired", "Appealed", "Withdrawn"],
  Appealed: ["Active", "Served", "Withdrawn"],
  Served: ["Active"],
  Expired: ["Active"],
  Withdrawn: ["Active"],
};

type Input = { staffId?: string; offense?: string; action?: string; date?: string };

function validate(input: Input, requireStaff: boolean) {
  const fieldErrors: Record<string, string> = {};
  const offense = (input.offense ?? "").trim();
  const action = (input.action ?? "").trim();
  const date = input.date ? new Date(input.date) : null;
  if (requireStaff && !input.staffId) fieldErrors.staffId = "Choose the staff member.";
  if (offense.length < 3) fieldErrors.offense = "Describe the offense (at least 3 characters).";
  if (offense.length > 300) fieldErrors.offense = "Keep the offense under 300 characters.";
  if (!SANCTIONS.includes(action)) fieldErrors.action = "Choose the action issued.";
  if (!date || isNaN(date.getTime())) fieldErrors.date = "Enter the date of the action.";
  else if (date.getTime() > Date.now() + 24 * 3600 * 1000) fieldErrors.date = "The date cannot be in the future.";
  return { offense, action, date: date ?? new Date(), fieldErrors };
}

export async function createDisciplinaryAction(input: Input): Promise<Result<{ id: string }>> {
  try {
    const actor = await getActor();
    const v = validate(input, true);
    if (Object.keys(v.fieldErrors).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: v.fieldErrors };
    const staff = await prisma.staff.findFirst({ where: { id: input.staffId, tenantId: actor.tenantId }, select: { id: true, firstName: true, lastName: true } });
    if (!staff) return { success: false, error: "That staff member was not found in this school.", fieldErrors: { staffId: "Not found." } };
    const row = await prisma.disciplinaryAction.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), staffId: staff.id, offense: v.offense, action: v.action, date: v.date, status: "Active" },
    });
    await audit(actor, "CREATE", "DisciplinaryAction", row.id, { staffId: staff.id, action: v.action });
    return { success: true, data: { id: row.id } };
  } catch (e) {
    console.error("createDisciplinaryAction", e);
    return { success: false, error: "Could not log the disciplinary action. Please try again." };
  }
}

export async function updateDisciplinaryAction(id: string, input: Input): Promise<Result> {
  try {
    const actor = await getActor();
    const v = validate(input, false);
    if (Object.keys(v.fieldErrors).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: v.fieldErrors };
    const n = await prisma.disciplinaryAction.updateMany({
      where: { id, tenantId: actor.tenantId },
      data: { offense: v.offense, action: v.action, date: v.date, ...stampUpdate(actor) },
    });
    if (!n.count) return { success: false, error: "Record not found." };
    await audit(actor, "UPDATE", "DisciplinaryAction", id, { action: v.action });
    return { success: true };
  } catch (e) {
    console.error("updateDisciplinaryAction", e);
    return { success: false, error: "Could not update the record. Please try again." };
  }
}

export async function changeDisciplinaryStatus(id: string, status: string, reason: string): Promise<Result> {
  try {
    const actor = await getActor();
    const why = (reason ?? "").trim();
    if (why.length < 5) return { success: false, error: "Give a reason for the status change (at least 5 characters)." };
    const row = await prisma.disciplinaryAction.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true } });
    if (!row) return { success: false, error: "Record not found." };
    const allowed = TRANSITIONS[row.status] ?? ["Active"];
    if (!allowed.includes(status)) return { success: false, error: `A ${row.status} record cannot be changed to ${status}.` };
    const n = await prisma.disciplinaryAction.updateMany({ where: { id, tenantId: actor.tenantId, status: row.status }, data: { status, ...stampUpdate(actor) } });
    if (!n.count) return { success: false, error: "This record was changed by someone else. Reload and try again." };
    await audit(actor, "STATUS", "DisciplinaryAction", id, { from: row.status, to: status, reason: why });
    return { success: true };
  } catch (e) {
    console.error("changeDisciplinaryStatus", e);
    return { success: false, error: "Could not change the status. Please try again." };
  }
}

export async function deleteDisciplinaryAction(id: string, reason: string): Promise<Result> {
  try {
    const actor = await getActor();
    const why = (reason ?? "").trim();
    if (why.length < 5) return { success: false, error: "Give a reason for deleting this record (at least 5 characters)." };
    const row = await prisma.disciplinaryAction.findFirst({ where: { id, tenantId: actor.tenantId }, select: { staffId: true, action: true, status: true } });
    if (!row) return { success: false, error: "Record not found." };
    await prisma.disciplinaryAction.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "DisciplinaryAction", id, { staffId: row.staffId, action: row.action, status: row.status, reason: why });
    return { success: true };
  } catch (e) {
    console.error("deleteDisciplinaryAction", e);
    return { success: false, error: "Could not delete the record. Please try again." };
  }
}
