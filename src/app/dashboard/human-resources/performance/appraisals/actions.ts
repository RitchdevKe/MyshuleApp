"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";
import { UserError, fail, activeStaffOptions, staffInTenant, staffName, fmtDate } from "../_lib/server";
import {
  APPRAISAL_CYCLES,
  SCORE_MIN,
  SCORE_MAX,
  periodLabel,
  splitPeriod,
  ratingFor,
  type AppraisalRow,
  type AppraisalStatus,
  type ActionResult,
  type StaffOption,
} from "../_lib/shared";

const include = {
  staff: { select: { firstName: true, lastName: true, jobTitle: true } },
  reviewer: { select: { firstName: true, lastName: true } },
} as const;

type Loaded = {
  id: string;
  staffId: string;
  reviewerId: string;
  type: string;
  status: string;
  score: number | null;
  notes: string | null;
  createdAt: Date;
  createdById: string | null;
  staff: { firstName: string; lastName: string; jobTitle: string };
  reviewer: { firstName: string; lastName: string };
};

function toRow(a: Loaded, names: Map<string, string>): AppraisalRow {
  const { cycle, year } = splitPeriod(a.type);
  return {
    id: a.id,
    staffId: a.staffId,
    employee: staffName(a.staff),
    role: a.staff.jobTitle,
    reviewerId: a.reviewerId,
    reviewer: staffName(a.reviewer),
    period: a.type,
    cycle,
    year,
    score: a.score,
    rating: ratingFor(a.score),
    status: a.status,
    notes: a.notes ?? "",
    date: fmtDate(a.createdAt),
    addedBy: (a.createdById && names.get(a.createdById)) || "",
  };
}

async function loadRow(tenantId: string, id: string, actorName?: { id: string; name: string }) {
  const a = await prisma.appraisal.findFirst({ where: { id, tenantId }, include });
  if (!a) return undefined;
  const names = actorName ? new Map([[actorName.id, actorName.name]]) : await userNames(tenantId, [a.createdById]);
  return toRow(a, names);
}

export async function getAppraisalsData(): Promise<{ appraisals: AppraisalRow[]; staff: StaffOption[] }> {
  const { tenantId } = await getActor();
  try {
    const [rows, staff] = await Promise.all([
      prisma.appraisal.findMany({ where: { tenantId }, include, orderBy: { createdAt: "desc" } }),
      activeStaffOptions(tenantId),
    ]);
    const names = await userNames(tenantId, rows.map((r) => r.createdById));
    return { appraisals: rows.map((r) => toRow(r, names)), staff };
  } catch (error) {
    console.error("performance: load appraisals failed", error);
    return { appraisals: [], staff: [] };
  }
}

export type AppraisalInput = {
  id?: string;
  staffId: string;
  reviewerId: string;
  cycle: string;
  year: number;
  score: number | null;
  notes?: string;
};

function validScore(score: number | null) {
  if (score === null || score === undefined) return null;
  if (typeof score !== "number" || !Number.isFinite(score) || score < SCORE_MIN || score > SCORE_MAX) {
    throw new UserError(`Score must be between ${SCORE_MIN.toFixed(1)} and ${SCORE_MAX.toFixed(1)}.`);
  }
  return Math.round(score * 10) / 10;
}

/** Creates a Draft appraisal, or edits one that is not yet Completed. */
export async function saveAppraisal(input: AppraisalInput): Promise<ActionResult<AppraisalRow>> {
  const actor = await getActor();
  try {
    const { tenantId } = actor;
    const staff = await staffInTenant(tenantId, input.staffId, "employee", !input.id);
    const reviewer = await staffInTenant(tenantId, input.reviewerId, "reviewer", true);
    if (staff.id === reviewer.id) throw new UserError("An employee cannot review their own appraisal. Choose a different reviewer.");
    if (!APPRAISAL_CYCLES.includes(input.cycle as (typeof APPRAISAL_CYCLES)[number])) throw new UserError("Choose a review cycle.");
    const year = Number(input.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new UserError("Enter a valid year for the review period.");
    const score = validScore(input.score);
    const notes = (input.notes ?? "").trim().slice(0, 2000) || null;
    const type = periodLabel(input.cycle, year);

    const duplicate = await prisma.appraisal.findFirst({
      where: { tenantId, staffId: staff.id, type, ...(input.id ? { NOT: { id: input.id } } : {}) },
      select: { id: true },
    });
    if (duplicate) throw new UserError(`${staffName(staff)} already has an appraisal for ${type}.`);

    if (input.id) {
      const existing = await prisma.appraisal.findFirst({ where: { id: input.id, tenantId }, select: { status: true } });
      if (!existing) throw new UserError("Appraisal not found.");
      if (existing.status === "Completed") throw new UserError("A completed appraisal cannot be edited.");
      const res = await prisma.appraisal.updateMany({
        where: { id: input.id, tenantId, status: { not: "Completed" } },
        data: { staffId: staff.id, reviewerId: reviewer.id, type, score, notes, ...stampUpdate(actor) },
      });
      if (res.count === 0) throw new UserError("Appraisal could not be updated (it may have been completed or deleted).");
      await audit(actor, "UPDATE", "Appraisal", input.id, { staffId: staff.id, reviewerId: reviewer.id, period: type, score });
      const row = await loadRow(tenantId, input.id);
      return { ok: true, row, message: "Appraisal updated." };
    }

    const created = await prisma.appraisal.create({
      data: { tenantId, ...stampCreate(actor), staffId: staff.id, reviewerId: reviewer.id, type, score, notes, status: "Draft" },
    });
    await audit(actor, "CREATE", "Appraisal", created.id, { staff: staffName(staff), reviewer: staffName(reviewer), period: type, score });
    const row = await loadRow(tenantId, created.id, { id: actor.userId, name: actor.name });
    return { ok: true, row, message: `Appraisal for ${staffName(staff)} (${type}) created as Draft.` };
  } catch (e) {
    return fail(e, "save the appraisal");
  }
}

const TRANSITIONS: Record<AppraisalStatus, AppraisalStatus[]> = {
  Draft: ["Submitted"],
  Submitted: ["Completed", "Draft"],
  Completed: [],
};

/** Moves an appraisal along Draft -> Submitted -> Completed (or returns a Submitted one to Draft). */
export async function setAppraisalStatus(id: string, to: AppraisalStatus): Promise<ActionResult<AppraisalRow>> {
  const actor = await getActor();
  try {
    const { tenantId } = actor;
    const a = await prisma.appraisal.findFirst({ where: { id, tenantId }, select: { status: true, score: true } });
    if (!a) throw new UserError("Appraisal not found.");
    const from = (a.status in TRANSITIONS ? a.status : "Draft") as AppraisalStatus;
    if (!TRANSITIONS[from].includes(to)) throw new UserError(`A ${a.status} appraisal cannot be moved to ${to}.`);
    if ((to === "Submitted" || to === "Completed") && a.score === null) {
      throw new UserError("Enter a score before submitting or completing the appraisal.");
    }
    const res = await prisma.appraisal.updateMany({
      where: { id, tenantId, status: a.status },
      data: { status: to, ...stampUpdate(actor) },
    });
    if (res.count === 0) throw new UserError("The appraisal was changed by someone else. Reload and try again.");
    const action = to === "Completed" ? "APPROVE" : to === "Draft" ? "REJECT" : "SUBMIT";
    await audit(actor, action, "Appraisal", id, { from: a.status, to });
    const row = await loadRow(tenantId, id);
    const msg = to === "Submitted" ? "Appraisal submitted for review." : to === "Completed" ? "Appraisal completed." : "Appraisal returned to Draft.";
    return { ok: true, row, message: msg };
  } catch (e) {
    return fail(e, "change the appraisal status");
  }
}

export async function deleteAppraisal(id: string): Promise<ActionResult> {
  const actor = await getActor();
  try {
    const a = await prisma.appraisal.findFirst({ where: { id, tenantId: actor.tenantId }, select: { type: true, staffId: true, status: true } });
    if (!a) throw new UserError("Appraisal not found.");
    const res = await prisma.appraisal.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (res.count === 0) throw new UserError("Appraisal not found.");
    await audit(actor, "DELETE", "Appraisal", id, { staffId: a.staffId, period: a.type, status: a.status });
    return { ok: true, message: "Appraisal deleted." };
  } catch (e) {
    return fail(e, "delete the appraisal");
  }
}
