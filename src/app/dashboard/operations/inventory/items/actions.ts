"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";
import { fmtKES } from "../_lib/format";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
type ItemInput = { code: string; name: string; category: string; unit: string; minStockLevel: number; unitCost: number };

function shape<T extends { unitCost: number; minStockLevel: number; inventoryBalances: { quantity: number }[] }>(item: T) {
  const qty = item.inventoryBalances.reduce((sum, bal) => sum + bal.quantity, 0);
  return {
    ...item,
    qty,
    status: qty <= 0 ? "Out of Stock" : qty <= item.minStockLevel ? "Low Stock" : "In Stock",
    value: fmtKES(item.unitCost),
  };
}

/** Active items of the signed-in school with on-hand quantity across all stores. */
export async function getInventoryItems() {
  const tenantId = await requireTenantId();
  const items = await prisma.inventoryItem.findMany({
    where: { tenantId, status: "ACTIVE" },
    include: { inventoryBalances: { select: { quantity: true } } },
    orderBy: { createdAt: "desc" },
  });
  return items.map(shape);
}

function clean(d: ItemInput) {
  const f = {
    code: (d.code || "").trim().toUpperCase(),
    name: (d.name || "").trim(),
    category: (d.category || "").trim(),
    unit: (d.unit || "").trim(),
    minStockLevel: Number(d.minStockLevel),
    unitCost: Number(d.unitCost),
  };
  if (!f.code) return { error: "SKU code is required." };
  if (f.name.length < 2) return { error: "Item name is required." };
  if (!f.category) return { error: "Category is required." };
  if (!f.unit) return { error: "Unit of measure is required." };
  if (!Number.isInteger(f.minStockLevel) || f.minStockLevel < 0) return { error: "Reorder level must be a whole number, 0 or more." };
  if (!Number.isFinite(f.unitCost) || f.unitCost < 0) return { error: "Unit cost cannot be negative." };
  return { f };
}

export async function createInventoryItem(data: ItemInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = clean(data);
  if (!c.f) return { ok: false, error: c.error! };
  // code is globally unique in the schema
  if (await prisma.inventoryItem.findUnique({ where: { code: c.f.code }, select: { id: true } })) return { ok: false, error: `SKU code ${c.f.code} is already used.` };
  const item = await prisma.inventoryItem.create({
    data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.f, status: "ACTIVE" },
    include: { inventoryBalances: { select: { quantity: true } } },
  });
  await audit(actor, "CREATE", "InventoryItem", item.id, { code: item.code, name: item.name });
  revalidatePath("/dashboard/operations/inventory/items");
  return { ok: true, data: shape(item), message: `${item.name} added.` };
}

export async function updateInventoryItem(id: string, data: ItemInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = clean(data);
  if (!c.f) return { ok: false, error: c.error! };
  const dup = await prisma.inventoryItem.findFirst({ where: { code: c.f.code, id: { not: id } }, select: { id: true } });
  if (dup) return { ok: false, error: `SKU code ${c.f.code} is already used.` };
  const res = await prisma.inventoryItem.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...c.f, ...stampUpdate(actor) } });
  if (!res.count) return { ok: false, error: "Item not found." };
  await audit(actor, "UPDATE", "InventoryItem", id, { changed: Object.keys(c.f) });
  const item = await prisma.inventoryItem.findFirst({ where: { id, tenantId: actor.tenantId }, include: { inventoryBalances: { select: { quantity: true } } } });
  revalidatePath("/dashboard/operations/inventory/items");
  return { ok: true, data: item ? shape(item) : undefined, message: "Item updated." };
}

/** Deletes an unused item; an item with stock history is archived (INACTIVE) so movements stay traceable. */
export async function deleteInventoryItem(id: string): Promise<Result<{ archived: boolean }>> {
  const actor = await getActor();
  const item = await prisma.inventoryItem.findFirst({
    where: { id, tenantId: actor.tenantId },
    select: { id: true, name: true, inventoryBalances: { select: { quantity: true } }, _count: { select: { movements: true, stockIssues: true } } },
  });
  if (!item) return { ok: false, error: "Item not found." };
  const onHand = item.inventoryBalances.reduce((s, b) => s + b.quantity, 0);
  if (onHand > 0) return { ok: false, error: `${item.name} still has ${onHand} in stock. Issue or adjust it to 0 before removing the item.` };
  if (item._count.movements || item._count.stockIssues) {
    await prisma.inventoryItem.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "INACTIVE", ...stampUpdate(actor) } });
    await audit(actor, "ARCHIVE", "InventoryItem", id, { name: item.name });
    revalidatePath("/dashboard/operations/inventory/items");
    return { ok: true, data: { archived: true }, message: `${item.name} has stock history, so it was archived instead of deleted.` };
  }
  await prisma.inventoryItem.deleteMany({ where: { id, tenantId: actor.tenantId } });
  await audit(actor, "DELETE", "InventoryItem", id, { name: item.name });
  revalidatePath("/dashboard/operations/inventory/items");
  return { ok: true, data: { archived: false }, message: `${item.name} deleted.` };
}
