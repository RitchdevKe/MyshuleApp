"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
type StoreInput = { name: string; location: string; managerId?: string };

async function loadStores(tenantId: string, id?: string) {
  const stores = await prisma.store.findMany({
    where: { tenantId, status: "ACTIVE", ...(id ? { id } : {}) },
    include: { manager: true, inventoryBalances: { include: { item: true } } },
    orderBy: { createdAt: "asc" },
  });
  return stores.map((store) => {
    let itemsCount = 0;
    let totalValue = 0;
    let totalUnits = 0;
    let lowStock = 0;
    store.inventoryBalances.forEach((bal) => {
      if (bal.quantity > 0) itemsCount++;
      totalUnits += bal.quantity;
      totalValue += bal.quantity * bal.item.unitCost;
      if (bal.item.minStockLevel > 0 && bal.quantity <= bal.item.minStockLevel) lowStock++;
    });
    return {
      id: store.id,
      name: store.name,
      location: store.location || "N/A",
      managerId: store.managerId,
      managerName: store.manager ? `${store.manager.firstName} ${store.manager.lastName}` : "Unassigned",
      itemsCount,
      totalValue,
      totalUnits,
      lowStock,
    };
  });
}

export async function getStores() {
  return loadStores(await requireTenantId());
}

async function clean(tenantId: string, d: StoreInput, exceptId?: string) {
  const name = (d.name || "").trim();
  if (name.length < 2) return { error: "Store name is required." };
  const managerId = d.managerId || null;
  if (managerId && !(await prisma.staff.findFirst({ where: { id: managerId, tenantId }, select: { id: true } }))) return { error: "Choose a manager from your staff list." };
  const dup = await prisma.store.findFirst({ where: { tenantId, status: "ACTIVE", name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (dup) return { error: "A store with this name already exists." };
  return { f: { name, location: (d.location || "").trim() || null, managerId } };
}

export async function createStore(data: StoreInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data);
  if (!c.f) return { ok: false, error: c.error! };
  const row = await prisma.store.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.f } });
  await audit(actor, "CREATE", "Store", row.id, { name: row.name });
  return { ok: true, data: (await loadStores(actor.tenantId, row.id))[0], message: `${row.name} created.` };
}

export async function updateStore(id: string, data: StoreInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data, id);
  if (!c.f) return { ok: false, error: c.error! };
  const res = await prisma.store.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...c.f, ...stampUpdate(actor) } });
  if (!res.count) return { ok: false, error: "Store not found." };
  await audit(actor, "UPDATE", "Store", id, { changed: Object.keys(c.f) });
  return { ok: true, data: (await loadStores(actor.tenantId, id))[0], message: "Store updated." };
}

/** A store holding stock cannot be removed; one with history is closed (INACTIVE); an unused one is deleted. */
export async function deleteStore(id: string): Promise<Result> {
  const actor = await getActor();
  const store = await prisma.store.findFirst({
    where: { id, tenantId: actor.tenantId },
    select: { name: true, inventoryBalances: { select: { quantity: true } }, _count: { select: { movementsFrom: true, movementsTo: true, stockIssues: true } } },
  });
  if (!store) return { ok: false, error: "Store not found." };
  const units = store.inventoryBalances.reduce((s, b) => s + b.quantity, 0);
  if (units > 0) return { ok: false, error: `${store.name} still holds ${units} units. Transfer or issue the stock first.` };
  if (store._count.movementsFrom || store._count.movementsTo || store._count.stockIssues) {
    await prisma.store.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "INACTIVE", ...stampUpdate(actor) } });
    await audit(actor, "ARCHIVE", "Store", id, { name: store.name });
    return { ok: true, message: `${store.name} has stock history, so it was closed instead of deleted.` };
  }
  await prisma.inventoryBalance.deleteMany({ where: { storeId: id, tenantId: actor.tenantId } });
  await prisma.store.deleteMany({ where: { id, tenantId: actor.tenantId } });
  await audit(actor, "DELETE", "Store", id, { name: store.name });
  return { ok: true, message: `${store.name} deleted.` };
}

export async function getStaffList() {
  const tenantId = await requireTenantId();
  const staff = await prisma.staff.findMany({
    where: { tenantId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
    orderBy: { firstName: "asc" },
  });
  return staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}` }));
}
