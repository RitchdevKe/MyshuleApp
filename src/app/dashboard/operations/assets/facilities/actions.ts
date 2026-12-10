"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
type FacilityInput = { name: string; type: string; capacity?: number | null; location?: string | null; status: string };

const include = { _count: { select: { assets: true, workOrders: true, inspections: true } } } as const;

export async function getFacilities() {
  const tenantId = await requireTenantId();
  return prisma.facility.findMany({ where: { tenantId }, include, orderBy: { createdAt: "desc" } });
}

async function clean(tenantId: string, d: FacilityInput, exceptId?: string) {
  const cap = d.capacity === null || d.capacity === undefined || (d.capacity as unknown) === "" ? null : Number(d.capacity);
  const f = { name: (d.name || "").trim(), type: (d.type || "").trim(), capacity: cap, location: (d.location || "").trim() || null, status: d.status };
  if (f.name.length < 2) return { error: "Facility name is required." };
  if (!f.type) return { error: "Facility type is required." };
  if (cap !== null && (!Number.isInteger(cap) || cap < 0)) return { error: "Capacity must be a whole number, 0 or more." };
  if (!["ACTIVE", "MAINTENANCE", "INACTIVE"].includes(f.status)) return { error: "Choose a valid status." };
  const dup = await prisma.facility.findFirst({ where: { tenantId, name: { equals: f.name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (dup) return { error: "A facility with this name already exists." };
  return { f };
}

export async function createFacility(data: FacilityInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data);
  if (!c.f) return { ok: false, error: c.error! };
  const row = await prisma.facility.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.f }, include });
  await audit(actor, "CREATE", "Facility", row.id, { name: row.name });
  return { ok: true, data: row, message: `${row.name} created.` };
}

export async function updateFacility(id: string, data: FacilityInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data, id);
  if (!c.f) return { ok: false, error: c.error! };
  const res = await prisma.facility.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...c.f, ...stampUpdate(actor) } });
  if (!res.count) return { ok: false, error: "Facility not found." };
  await audit(actor, "UPDATE", "Facility", id, { changed: Object.keys(c.f) });
  const row = await prisma.facility.findFirst({ where: { id, tenantId: actor.tenantId }, include });
  return { ok: true, data: row, message: "Facility updated." };
}

/** A facility still holding assets, work orders, inspections or bookings is deactivated instead of deleted. */
export async function deleteFacility(id: string): Promise<Result<{ archived: boolean }>> {
  const actor = await getActor();
  const f = await prisma.facility.findFirst({
    where: { id, tenantId: actor.tenantId },
    select: { name: true, _count: { select: { assets: true, workOrders: true, inspections: true, resourceBookings: true } } },
  });
  if (!f) return { ok: false, error: "Facility not found." };
  const c = f._count;
  if (c.assets || c.workOrders || c.inspections || c.resourceBookings) {
    await prisma.facility.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "INACTIVE", ...stampUpdate(actor) } });
    await audit(actor, "ARCHIVE", "Facility", id, { name: f.name });
    return { ok: true, data: { archived: true }, message: `${f.name} has linked assets/work orders/inspections/bookings, so it was marked INACTIVE instead of deleted.` };
  }
  await prisma.facility.deleteMany({ where: { id, tenantId: actor.tenantId } });
  await audit(actor, "DELETE", "Facility", id, { name: f.name });
  return { ok: true, data: { archived: false }, message: `${f.name} deleted.` };
}
