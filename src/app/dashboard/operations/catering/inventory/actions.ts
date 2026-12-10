"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const REVALIDATE_PATH = "/dashboard/operations/catering/inventory";
type Res = { success: true; id?: string } | { success: false; error: string };
type FoodInput = { itemName: string; category: string; quantity: number; unit: string; minLevel?: number; expiryDate?: string; status?: string };

/** Stock status always follows the numbers: 0 = out, at/below minimum = low. */
function stockStatus(quantity: number, minLevel: number) {
  if (quantity <= 0) return "OUT_OF_STOCK";
  if (quantity <= minLevel) return "LOW_STOCK";
  return "IN_STOCK";
}

export async function getFoodInventory() {
  const actor = await getActor();
  const items = await prisma.foodInventory.findMany({ where: { tenantId: actor.tenantId }, orderBy: { itemName: "asc" } });
  return items.map((i) => ({
    id: i.id,
    itemName: i.itemName,
    category: i.category,
    quantity: i.quantity,
    unit: i.unit,
    minLevel: i.minLevel,
    expiryDate: i.expiryDate?.toISOString() || null,
    status: stockStatus(i.quantity, i.minLevel),
    createdAt: i.createdAt.toISOString(),
  }));
}

export async function getFoodInventoryStats() {
  const items = await getFoodInventory();
  return {
    totalItems: items.length,
    lowStock: items.filter((i) => i.status === "LOW_STOCK").length,
    outOfStock: items.filter((i) => i.status === "OUT_OF_STOCK").length,
    categories: new Set(items.map((i) => i.category)).size,
  };
}

function clean(data: FoodInput) {
  const itemName = data.itemName?.trim();
  if (!itemName) throw new Error("Item name is required.");
  if (!data.category?.trim()) throw new Error("Choose a category.");
  const unit = data.unit?.trim();
  if (!unit) throw new Error("Unit is required.");
  const quantity = Number(data.quantity);
  const minLevel = Number(data.minLevel ?? 0);
  if (!Number.isFinite(quantity) || quantity < 0) throw new Error("Quantity must be 0 or more.");
  if (!Number.isFinite(minLevel) || minLevel < 0) throw new Error("Minimum level must be 0 or more.");
  let expiryDate: Date | null = null;
  if (data.expiryDate) {
    expiryDate = new Date(data.expiryDate);
    if (Number.isNaN(expiryDate.getTime())) throw new Error("Enter a valid expiry date.");
  }
  return { itemName, category: data.category.trim(), unit, quantity, minLevel, expiryDate, status: stockStatus(quantity, minLevel) };
}

const err = (e: unknown): Res => ({ success: false, error: e instanceof Error ? e.message : "Something went wrong." });

export async function createFoodItem(data: FoodInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = clean(data);
    const dup = await prisma.foodInventory.findFirst({ where: { tenantId: actor.tenantId, itemName: { equals: fields.itemName, mode: "insensitive" } } });
    if (dup) throw new Error(`"${fields.itemName}" is already in the food inventory. Edit it instead.`);
    const row = await prisma.foodInventory.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "FoodInventory", row.id, { itemName: fields.itemName, quantity: fields.quantity });
    revalidatePath(REVALIDATE_PATH);
    return { success: true, id: row.id };
  } catch (e) {
    return err(e);
  }
}

export async function updateFoodItem(id: string, data: FoodInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = clean(data);
    const dup = await prisma.foodInventory.findFirst({ where: { tenantId: actor.tenantId, id: { not: id }, itemName: { equals: fields.itemName, mode: "insensitive" } } });
    if (dup) throw new Error(`Another item is already called "${fields.itemName}".`);
    const res = await prisma.foodInventory.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) throw new Error("Item not found.");
    await audit(actor, "UPDATE", "FoodInventory", id, { itemName: fields.itemName, quantity: fields.quantity });
    revalidatePath(REVALIDATE_PATH);
    return { success: true, id };
  } catch (e) {
    return err(e);
  }
}

export async function deleteFoodItem(id: string): Promise<Res> {
  try {
    const actor = await getActor();
    const row = await prisma.foodInventory.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!row) throw new Error("Item not found.");
    await prisma.foodInventory.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "FoodInventory", id, { itemName: row.itemName });
    revalidatePath(REVALIDATE_PATH);
    return { success: true };
  } catch (e) {
    return err(e);
  }
}
