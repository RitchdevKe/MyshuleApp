"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";
import { UserError, fail, activeStaffOptions, staffInTenant, staffName } from "../_lib/server";
import { GOAL_STATUSES, type GoalRow, type ActionResult, type StaffOption } from "../_lib/shared";

const include = { staff: { select: { firstName: true, lastName: true, department: true } } } as const;

type Loaded = {
  id: string;
  staffId: string;
  title: string;
  description: string | null;
  status: string;
  progress: number;
  dueDate: Date;
  createdById: string | null;
  staff: { firstName: string; lastName: string; department: string };
};

function toRow(g: Loaded, names: Map<string, string>): GoalRow {
  return {
    id: g.id,
    staffId: g.staffId,
    owner: staffName(g.staff),
    department: String(g.staff.department),
    title: g.title,
    description: g.description ?? "",
    progress: g.progress,
    status: g.status,
    dueDate: g.dueDate.toISOString().slice(0, 10),
    addedBy: (g.createdById && names.get(g.createdById)) || "",
  };
}

async function loadRow(tenantId: string, id: string) {
  const g = await prisma.goal.findFirst({ where: { id, tenantId }, include });
  if (!g) return undefined;
  return toRow(g, await userNames(tenantId, [g.createdById]));
}

export async function getGoalsData(): Promise<{ goals: GoalRow[]; staff: StaffOption[] }> {
  const { tenantId } = await getActor();
  try {
    const [rows, staff] = await Promise.all([
      prisma.goal.findMany({ where: { tenantId }, include, orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }] }),
      activeStaffOptions(tenantId),
    ]);
    const names = await userNames(tenantId, rows.map((r) => r.createdById));
    return { goals: rows.map((r) => toRow(r, names)), staff };
  } catch (error) {
    console.error("performance: load goals failed", error);
    return { goals: [], staff: [] };
  }
}

export type GoalInput = {
  id?: string;
  staffId: string;
  title: string;
  description?: string;
  status: string;
  progress: number;
  dueDate: string;
};

function validProgress(p: unknown) {
  const n = Number(p);
  if (!Number.isInteger(n) || n < 0 || n > 100) throw new UserError("Progress must be a whole number from 0 to 100.");
  return n;
}

/** Status and progress stay consistent: 100% means Completed, Completed means 100%. */
function reconcile(status: string, progress: number) {
  if (status === "Completed" || progress === 100) return { status: "Completed", progress: 100 };
  return { status, progress };
}

export async function saveGoal(input: GoalInput): Promise<ActionResult<GoalRow>> {
  const actor = await getActor();
  try {
    const { tenantId } = actor;
    const staff = await staffInTenant(tenantId, input.staffId, "goal owner", !input.id);
    const title = (input.title ?? "").trim();
    if (title.length < 3) throw new UserError("Enter a goal title (at least 3 characters).");
    if (title.length > 200) throw new UserError("Goal title is too long (max 200 characters).");
    if (!GOAL_STATUSES.includes(input.status as (typeof GOAL_STATUSES)[number])) throw new UserError("Choose a valid status.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate ?? "")) throw new UserError("Choose a due date.");
    const dueDate = new Date(`${input.dueDate}T00:00:00.000Z`);
    if (Number.isNaN(dueDate.getTime())) throw new UserError("Choose a valid due date.");
    const { status, progress } = reconcile(input.status, validProgress(input.progress));
    const description = (input.description ?? "").trim().slice(0, 2000) || null;
    const fields = { staffId: staff.id, title, description, status, progress, dueDate };

    if (input.id) {
      const res = await prisma.goal.updateMany({ where: { id: input.id, tenantId }, data: { ...fields, ...stampUpdate(actor) } });
      if (res.count === 0) throw new UserError("Goal not found.");
      await audit(actor, "UPDATE", "Goal", input.id, { title, staffId: staff.id, status, progress });
      return { ok: true, row: await loadRow(tenantId, input.id), message: "Goal updated." };
    }
    const created = await prisma.goal.create({ data: { tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "Goal", created.id, { title, staff: staffName(staff), dueDate: input.dueDate });
    return { ok: true, row: await loadRow(tenantId, created.id), message: `Goal created for ${staffName(staff)}.` };
  } catch (e) {
    return fail(e, "save the goal");
  }
}

/** Quick progress update from the goal card; 100 marks the goal Completed. */
export async function setGoalProgress(id: string, progressIn: number): Promise<ActionResult<GoalRow>> {
  const actor = await getActor();
  try {
    const progress = validProgress(progressIn);
    const g = await prisma.goal.findFirst({ where: { id, tenantId: actor.tenantId }, select: { status: true, progress: true } });
    if (!g) throw new UserError("Goal not found.");
    const status = progress === 100 ? "Completed" : g.status === "Completed" ? "On Track" : g.status;
    await prisma.goal.updateMany({ where: { id, tenantId: actor.tenantId }, data: { progress, status, ...stampUpdate(actor) } });
    await audit(actor, progress === 100 ? "COMPLETE" : "UPDATE", "Goal", id, { progress: { from: g.progress, to: progress }, status });
    return { ok: true, row: await loadRow(actor.tenantId, id), message: progress === 100 ? "Goal marked completed." : `Progress set to ${progress}%.` };
  } catch (e) {
    return fail(e, "update the goal progress");
  }
}

export async function deleteGoal(id: string): Promise<ActionResult> {
  const actor = await getActor();
  try {
    const g = await prisma.goal.findFirst({ where: { id, tenantId: actor.tenantId }, select: { title: true, staffId: true } });
    if (!g) throw new UserError("Goal not found.");
    await prisma.goal.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Goal", id, { title: g.title, staffId: g.staffId });
    return { ok: true, message: "Goal deleted." };
  } catch (e) {
    return fail(e, "delete the goal");
  }
}
