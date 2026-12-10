"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const REVALIDATE_PATH = "/dashboard/operations/catering/kitchen";
const STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED"];
type Res = { success: true; id?: string } | { success: false; error: string };
type TaskInput = { title: string; description?: string; assignedTo?: string; dueDate: string; status?: string };

export async function getKitchenTasks() {
  const actor = await getActor();
  const tasks = await prisma.kitchenTask.findMany({ where: { tenantId: actor.tenantId }, orderBy: { dueDate: "asc" } });
  return tasks.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    assignedTo: t.assignedTo,
    dueDate: t.dueDate.toISOString(),
    status: t.status,
    createdAt: t.createdAt.toISOString(),
  }));
}

export async function getKitchenStats() {
  const actor = await getActor();
  const tasks = await prisma.kitchenTask.findMany({ where: { tenantId: actor.tenantId }, select: { status: true } });
  return {
    totalTasks: tasks.length,
    pending: tasks.filter((t) => t.status === "PENDING").length,
    inProgress: tasks.filter((t) => t.status === "IN_PROGRESS").length,
    completed: tasks.filter((t) => t.status === "COMPLETED").length,
  };
}

/** Active staff of the signed-in school, for the "assigned to" picker. */
export async function getKitchenStaff() {
  const actor = await getActor();
  const staff = await prisma.staff.findMany({
    where: { tenantId: actor.tenantId, status: "ACTIVE" },
    select: { firstName: true, lastName: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return staff.map((s) => `${s.firstName} ${s.lastName}`);
}

function clean(data: TaskInput) {
  const title = data.title?.trim();
  if (!title) throw new Error("Task title is required.");
  const dueDate = new Date(data.dueDate);
  if (!data.dueDate || Number.isNaN(dueDate.getTime())) throw new Error("Enter a valid due date.");
  const status = data.status && STATUSES.includes(data.status) ? data.status : "PENDING";
  return { title, description: data.description?.trim() || null, assignedTo: data.assignedTo?.trim() || null, dueDate, status };
}

const err = (e: unknown): Res => ({ success: false, error: e instanceof Error ? e.message : "Something went wrong." });

export async function createKitchenTask(data: TaskInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = clean(data);
    const row = await prisma.kitchenTask.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "KitchenTask", row.id, { title: fields.title });
    revalidatePath(REVALIDATE_PATH);
    return { success: true, id: row.id };
  } catch (e) {
    return err(e);
  }
}

export async function updateKitchenTask(id: string, data: TaskInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = clean(data);
    const res = await prisma.kitchenTask.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) throw new Error("Task not found.");
    await audit(actor, "UPDATE", "KitchenTask", id, { title: fields.title, status: fields.status });
    revalidatePath(REVALIDATE_PATH);
    return { success: true, id };
  } catch (e) {
    return err(e);
  }
}

export async function deleteKitchenTask(id: string): Promise<Res> {
  try {
    const actor = await getActor();
    const row = await prisma.kitchenTask.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!row) throw new Error("Task not found.");
    await prisma.kitchenTask.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "KitchenTask", id, { title: row.title });
    revalidatePath(REVALIDATE_PATH);
    return { success: true };
  } catch (e) {
    return err(e);
  }
}
