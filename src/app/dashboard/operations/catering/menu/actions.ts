"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const REVALIDATE_PATH = "/dashboard/operations/catering/menu";
const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const MEALS = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];
type Res = { success: true; id?: string } | { success: false; error: string };
type MenuInput = { dayOfWeek: string; mealType: string; name: string; description?: string; status?: string };

export async function getMenuItems() {
  const actor = await getActor();
  const items = await prisma.cateringMenu.findMany({
    where: { tenantId: actor.tenantId },
    orderBy: [{ dayOfWeek: "asc" }, { mealType: "asc" }],
  });
  return items.map((i) => ({
    id: i.id,
    dayOfWeek: i.dayOfWeek,
    mealType: i.mealType,
    name: i.name,
    description: i.description,
    status: i.status,
    createdAt: i.createdAt.toISOString(),
  }));
}

export async function getMenuStats() {
  const actor = await getActor();
  const items = await prisma.cateringMenu.findMany({ where: { tenantId: actor.tenantId }, select: { status: true, dayOfWeek: true } });
  return {
    totalItems: items.length,
    activeMeals: items.filter((i) => i.status === "ACTIVE").length,
    daysPlanned: new Set(items.map((i) => i.dayOfWeek)).size,
  };
}

function clean(data: MenuInput) {
  const name = data.name?.trim();
  if (!name) throw new Error("Meal name is required.");
  if (!DAYS.includes(data.dayOfWeek)) throw new Error("Choose a valid day.");
  if (!MEALS.includes(data.mealType)) throw new Error("Choose a valid meal type.");
  return { name, dayOfWeek: data.dayOfWeek, mealType: data.mealType, description: data.description?.trim() || null, status: data.status === "INACTIVE" ? "INACTIVE" : "ACTIVE" };
}

const err = (e: unknown): Res => ({ success: false, error: e instanceof Error ? e.message : "Something went wrong." });

export async function createMenuItem(data: MenuInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = clean(data);
    const row = await prisma.cateringMenu.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "CateringMenu", row.id, { name: fields.name, day: fields.dayOfWeek, meal: fields.mealType });
    revalidatePath(REVALIDATE_PATH);
    return { success: true, id: row.id };
  } catch (e) {
    return err(e);
  }
}

export async function updateMenuItem(id: string, data: MenuInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = clean(data);
    const res = await prisma.cateringMenu.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) throw new Error("Menu item not found.");
    await audit(actor, "UPDATE", "CateringMenu", id, { name: fields.name });
    revalidatePath(REVALIDATE_PATH);
    return { success: true, id };
  } catch (e) {
    return err(e);
  }
}

export async function deleteMenuItem(id: string): Promise<Res> {
  try {
    const actor = await getActor();
    const row = await prisma.cateringMenu.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!row) throw new Error("Menu item not found.");
    await prisma.cateringMenu.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "CateringMenu", id, { name: row.name });
    revalidatePath(REVALIDATE_PATH);
    return { success: true };
  } catch (e) {
    return err(e);
  }
}
