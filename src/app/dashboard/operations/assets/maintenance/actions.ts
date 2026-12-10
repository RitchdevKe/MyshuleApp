"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit, type Actor } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
type MaintInput = { assetId: string; type: string; description: string; cost: number; date: Date | string; status: string; performedBy: string };

const include = { asset: true } as const;

export async function getMaintenanceRecords() {
  const tenantId = await requireTenantId();
  return prisma.maintenanceRecord.findMany({ where: { tenantId }, include, orderBy: { date: "desc" } });
}

/** Assets of this school for the picker (retired/lost excluded). */
export async function getAssets() {
  const tenantId = await requireTenantId();
  return prisma.asset.findMany({
    where: { tenantId, status: { in: ["ACTIVE", "MAINTENANCE"] } },
    select: { id: true, name: true, assetTag: true },
    orderBy: { name: "asc" },
  });
}

async function clean(tenantId: string, d: MaintInput) {
  const date = new Date(d.date);
  const f = {
    assetId: d.assetId,
    type: d.type,
    description: (d.description || "").trim(),
    cost: Number(d.cost || 0),
    date,
    status: d.status,
    performedBy: (d.performedBy || "").trim() || null,
  };
  if (!f.assetId || !(await prisma.asset.findFirst({ where: { id: f.assetId, tenantId }, select: { id: true } }))) return { error: "Choose an asset." };
  if (!["PREVENTIVE", "CORRECTIVE"].includes(f.type)) return { error: "Choose a maintenance type." };
  if (f.description.length < 3) return { error: "Describe the maintenance task." };
  if (!Number.isFinite(f.cost) || f.cost < 0) return { error: "Cost cannot be negative." };
  if (Number.isNaN(date.getTime())) return { error: "Date is not valid." };
  if (!["SCHEDULED", "IN_PROGRESS", "COMPLETED"].includes(f.status)) return { error: "Choose a valid status." };
  return { f };
}

/** Keeps the asset's status in step: in progress -> MAINTENANCE, completed -> back to ACTIVE. */
async function syncAsset(actor: Actor, assetId: string, status: string) {
  if (status === "IN_PROGRESS")
    await prisma.asset.updateMany({ where: { id: assetId, tenantId: actor.tenantId, status: "ACTIVE" }, data: { status: "MAINTENANCE", ...stampUpdate(actor) } });
  if (status === "COMPLETED") {
    const open = await prisma.maintenanceRecord.count({ where: { tenantId: actor.tenantId, assetId, status: "IN_PROGRESS" } });
    if (!open) await prisma.asset.updateMany({ where: { id: assetId, tenantId: actor.tenantId, status: "MAINTENANCE" }, data: { status: "ACTIVE", ...stampUpdate(actor) } });
  }
}

export async function createMaintenanceRecord(data: MaintInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data);
  if (!c.f) return { ok: false, error: c.error! };
  const record = await prisma.maintenanceRecord.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.f }, include });
  await syncAsset(actor, record.assetId, record.status);
  await audit(actor, "CREATE", "MaintenanceRecord", record.id, { assetId: record.assetId, type: record.type, status: record.status });
  return { ok: true, data: record, message: `Maintenance for ${record.asset.name} saved.` };
}

export async function updateMaintenanceStatus(id: string, status: string): Promise<Result> {
  const actor = await getActor();
  if (!["SCHEDULED", "IN_PROGRESS", "COMPLETED"].includes(status)) return { ok: false, error: "Choose a valid status." };
  const rec = await prisma.maintenanceRecord.findFirst({ where: { id, tenantId: actor.tenantId }, select: { assetId: true } });
  if (!rec) return { ok: false, error: "Record not found." };
  await prisma.maintenanceRecord.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status, ...stampUpdate(actor) } });
  await syncAsset(actor, rec.assetId, status);
  await audit(actor, "UPDATE", "MaintenanceRecord", id, { status });
  return { ok: true };
}

export async function deleteMaintenanceRecord(id: string): Promise<Result> {
  const actor = await getActor();
  const rec = await prisma.maintenanceRecord.findFirst({ where: { id, tenantId: actor.tenantId }, select: { assetId: true, description: true } });
  if (!rec) return { ok: false, error: "Record not found." };
  await prisma.maintenanceRecord.deleteMany({ where: { id, tenantId: actor.tenantId } });
  await syncAsset(actor, rec.assetId, "COMPLETED");
  await audit(actor, "DELETE", "MaintenanceRecord", id, { assetId: rec.assetId, description: rec.description });
  return { ok: true, message: "Maintenance record deleted." };
}

export async function updateMaintenanceRecord(id: string, data: MaintInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data);
  if (!c.f) return { ok: false, error: c.error! };
  const res = await prisma.maintenanceRecord.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...c.f, ...stampUpdate(actor) } });
  if (!res.count) return { ok: false, error: "Record not found." };
  await syncAsset(actor, c.f.assetId, c.f.status);
  await audit(actor, "UPDATE", "MaintenanceRecord", id, { changed: Object.keys(c.f), status: c.f.status });
  const record = await prisma.maintenanceRecord.findFirst({ where: { id, tenantId: actor.tenantId }, include });
  return { ok: true, data: record, message: "Maintenance record updated." };
}
