"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { fail, okData, text, errMsg, parseDate, type Result } from "../_lib/server";

const STATUSES = ["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"];

type ItemRow = {
  id: string; tenantId: string; itemName: string; quantity: number; unit: string | null;
  expiryDate: Date | null; status: string; createdAt: Date; updatedAt: Date;
};
const view = (item: ItemRow) => ({
  id: item.id,
  tenantId: item.tenantId,
  itemName: item.itemName,
  quantity: item.quantity,
  unit: item.unit,
  status: item.status,
  expiryDate: item.expiryDate ? item.expiryDate.toISOString() : null,
  createdAt: item.createdAt.toISOString(),
  updatedAt: item.updatedAt.toISOString(),
});
export type ClinicItemView = ReturnType<typeof view>;

export async function getClinicInventory() {
  const tenantId = await requireTenantId();
  const items = await prisma.clinicInventory.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
  return items.map(view);
}

export async function getClinicStats() {
  const tenantId = await requireTenantId();
  const items = await prisma.clinicInventory.findMany({ where: { tenantId }, select: { quantity: true, status: true } });
  return {
    totalStock: items.reduce((sum, item) => sum + item.quantity, 0),
    lowStockItems: items.filter((i) => i.status === "LOW_STOCK").length,
    outOfStockItems: items.filter((i) => i.status === "OUT_OF_STOCK").length,
  };
}

type ItemInput = { itemName: string; quantity: number; unit?: string; expiryDate?: string; status?: string };

function clean(data: ItemInput) {
  const itemName = text(data?.itemName, 120);
  if (!itemName) return { error: "Item name is required." };
  const quantity = Number(data?.quantity);
  if (!Number.isInteger(quantity) || quantity < 0) return { error: "Quantity must be a whole number of 0 or more." };
  const expiryDate = data?.expiryDate ? parseDate(data.expiryDate) : null;
  if (data?.expiryDate && !expiryDate) return { error: "Expiry date is not valid." };
  let status = STATUSES.includes(String(data?.status)) ? String(data.status) : "IN_STOCK";
  if (quantity === 0) status = "OUT_OF_STOCK";
  else if (status === "OUT_OF_STOCK") status = "LOW_STOCK";
  return { fields: { itemName, quantity, unit: text(data?.unit, 40) || null, expiryDate, status } };
}

export async function createClinicInventoryItem(data: ItemInput): Promise<Result<ClinicItemView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const dup = await prisma.clinicInventory.findFirst({
      where: { tenantId: actor.tenantId, itemName: { equals: c.fields.itemName, mode: "insensitive" } },
      select: { id: true },
    });
    if (dup) return fail(`"${c.fields.itemName}" is already in the clinic stock. Edit it instead.`);
    const item = await prisma.clinicInventory.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.fields } });
    await audit(actor, "CREATE", "ClinicInventory", item.id, { itemName: item.itemName, quantity: item.quantity });
    revalidatePath("/dashboard/operations/health/clinic");
    return okData(view(item));
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function updateClinicInventoryItem(id: string, data: ItemInput): Promise<Result<ClinicItemView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const dup = await prisma.clinicInventory.findFirst({
      where: { tenantId: actor.tenantId, id: { not: String(id) }, itemName: { equals: c.fields.itemName, mode: "insensitive" } },
      select: { id: true },
    });
    if (dup) return fail(`Another item is already called "${c.fields.itemName}".`);
    const res = await prisma.clinicInventory.updateMany({
      where: { id: String(id), tenantId: actor.tenantId },
      data: { ...c.fields, ...stampUpdate(actor) },
    });
    if (!res.count) return fail("Item not found.");
    await audit(actor, "UPDATE", "ClinicInventory", String(id), { itemName: c.fields.itemName, quantity: c.fields.quantity, status: c.fields.status });
    const item = await prisma.clinicInventory.findFirst({ where: { id: String(id), tenantId: actor.tenantId } });
    revalidatePath("/dashboard/operations/health/clinic");
    return okData(view(item!));
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function deleteClinicInventoryItem(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const item = await prisma.clinicInventory.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { itemName: true } });
    if (!item) return fail("Item not found.");
    await prisma.clinicInventory.deleteMany({ where: { id: String(id), tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "ClinicInventory", String(id), { itemName: item.itemName });
    revalidatePath("/dashboard/operations/health/clinic");
    return okData(undefined);
  } catch (e) {
    return fail(errMsg(e));
  }
}
