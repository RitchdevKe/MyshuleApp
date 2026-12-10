"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
type InspInput = { facilityId: string; inspector: string; status: string; notes: string; date: string };
const include = { facility: true } as const;

export async function getInspections() {
  const tenantId = await requireTenantId();
  return prisma.inspection.findMany({ where: { tenantId }, include, orderBy: { date: "desc" } });
}

export async function getFacilities() {
  const tenantId = await requireTenantId();
  return prisma.facility.findMany({ where: { tenantId, status: { not: "INACTIVE" } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

async function clean(tenantId: string, d: InspInput) {
  const date = new Date(d.date);
  const f = { facilityId: d.facilityId, inspector: (d.inspector || "").trim(), status: d.status, notes: (d.notes || "").trim() || null, date };
  if (!f.facilityId || !(await prisma.facility.findFirst({ where: { id: f.facilityId, tenantId }, select: { id: true } }))) return { error: "Choose the facility inspected." };
  if (f.inspector.length < 2) return { error: "Inspector name is required." };
  if (!["PENDING", "PASSED", "FAILED", "NEEDS_ATTENTION"].includes(f.status)) return { error: "Choose a valid result." };
  if (Number.isNaN(date.getTime())) return { error: "Date is not valid." };
  if ((f.status === "FAILED" || f.status === "NEEDS_ATTENTION") && !f.notes) return { error: "Add notes describing what failed or needs attention." };
  return { f };
}

export async function createInspection(data: InspInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data);
  if (!c.f) return { ok: false, error: c.error! };
  const row = await prisma.inspection.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.f }, include });
  await audit(actor, "CREATE", "Inspection", row.id, { facilityId: row.facilityId, status: row.status });
  return { ok: true, data: row, message: `Inspection of ${row.facility.name} saved.` };
}

export async function deleteInspection(inspectionId: string): Promise<Result> {
  const actor = await getActor();
  const res = await prisma.inspection.deleteMany({ where: { id: inspectionId, tenantId: actor.tenantId } });
  if (!res.count) return { ok: false, error: "Inspection not found." };
  await audit(actor, "DELETE", "Inspection", inspectionId);
  return { ok: true, message: "Inspection deleted." };
}

export async function updateInspection(inspectionId: string, data: InspInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = await clean(actor.tenantId, data);
  if (!c.f) return { ok: false, error: c.error! };
  const res = await prisma.inspection.updateMany({ where: { id: inspectionId, tenantId: actor.tenantId }, data: { ...c.f, ...stampUpdate(actor) } });
  if (!res.count) return { ok: false, error: "Inspection not found." };
  await audit(actor, "UPDATE", "Inspection", inspectionId, { status: c.f.status });
  const row = await prisma.inspection.findFirst({ where: { id: inspectionId, tenantId: actor.tenantId }, include });
  return { ok: true, data: row, message: "Inspection updated." };
}
