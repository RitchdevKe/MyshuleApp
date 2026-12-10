"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
type AssetInput = { name: string; assetTag: string; category: string; status: string; condition: string; purchaseCost?: number; facilityId?: string | null; purchaseDate?: string | null };

const STATUSES = ["ACTIVE", "MAINTENANCE", "RETIRED", "LOST"];
const CONDITIONS = ["EXCELLENT", "GOOD", "FAIR", "POOR", "CRITICAL"];

export async function getAssets() {
  const tenantId = await requireTenantId();
  return prisma.asset.findMany({ where: { tenantId }, include: { facility: true }, orderBy: { createdAt: "desc" } });
}

async function clean(tenantId: string, d: AssetInput, exceptId?: string) {
  const f = {
    name: (d.name || "").trim(),
    assetTag: (d.assetTag || "").trim().toUpperCase(),
    category: (d.category || "").trim(),
    status: d.status,
    condition: d.condition,
    purchaseCost: Number(d.purchaseCost ?? 0),
    facilityId: d.facilityId || null,
  };
  if (f.name.length < 2) return { error: "Asset name is required." };
  if (!f.assetTag) return { error: "Asset tag is required." };
  if (!f.category) return { error: "Category is required." };
  if (!STATUSES.includes(f.status)) return { error: "Choose a valid status." };
  if (!CONDITIONS.includes(f.condition)) return { error: "Choose a valid condition." };
  if (!Number.isFinite(f.purchaseCost) || f.purchaseCost < 0) return { error: "Purchase cost cannot be negative." };
  if (f.facilityId && !(await prisma.facility.findFirst({ where: { id: f.facilityId, tenantId }, select: { id: true } }))) return { error: "Facility not found." };
  // assetTag is globally unique in the schema
  const dup = await prisma.asset.findFirst({ where: { assetTag: f.assetTag, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (dup) return { error: `Asset tag ${f.assetTag} is already used.` };
  return { f };
}

export async function createAsset(data: AssetInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data);
  if (!c.f) return { ok: false, error: c.error! };
  const row = await prisma.asset.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.f }, include: { facility: true } });
  await audit(actor, "CREATE", "Asset", row.id, { assetTag: row.assetTag, name: row.name, facilityId: row.facilityId });
  return { ok: true, data: row, message: `${row.name} (${row.assetTag}) added.` };
}

export async function updateAsset(id: string, data: AssetInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data, id);
  if (!c.f) return { ok: false, error: c.error! };
  const res = await prisma.asset.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...c.f, ...stampUpdate(actor) } });
  if (!res.count) return { ok: false, error: "Asset not found." };
  await audit(actor, "UPDATE", "Asset", id, { changed: Object.keys(c.f), status: c.f.status, facilityId: c.f.facilityId });
  const row = await prisma.asset.findFirst({ where: { id, tenantId: actor.tenantId }, include: { facility: true } });
  return { ok: true, data: row, message: "Asset updated." };
}

/** Deletes an asset with no history; one with work orders or maintenance is retired instead so the history stays. */
export async function deleteAsset(id: string): Promise<Result<{ archived: boolean }>> {
  const actor = await getActor();
  const a = await prisma.asset.findFirst({ where: { id, tenantId: actor.tenantId }, select: { name: true, _count: { select: { workOrders: true, maintenanceRecords: true } } } });
  if (!a) return { ok: false, error: "Asset not found." };
  if (a._count.workOrders || a._count.maintenanceRecords) {
    await prisma.asset.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "RETIRED", ...stampUpdate(actor) } });
    await audit(actor, "ARCHIVE", "Asset", id, { name: a.name });
    return { ok: true, data: { archived: true }, message: `${a.name} has maintenance/work-order history, so it was marked RETIRED instead of deleted.` };
  }
  await prisma.asset.deleteMany({ where: { id, tenantId: actor.tenantId } });
  await audit(actor, "DELETE", "Asset", id, { name: a.name });
  return { ok: true, data: { archived: false }, message: `${a.name} deleted.` };
}
