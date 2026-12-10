"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
const STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
const include = { facility: true, asset: true } as const;

export async function getWorkOrders() {
  const tenantId = await requireTenantId();
  return prisma.workOrder.findMany({ where: { tenantId }, include, orderBy: { createdAt: "desc" } });
}

export async function getFacilities() {
  const tenantId = await requireTenantId();
  return prisma.facility.findMany({ where: { tenantId, status: { not: "INACTIVE" } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

export async function getAssets() {
  const tenantId = await requireTenantId();
  return prisma.asset.findMany({
    where: { tenantId, status: { in: ["ACTIVE", "MAINTENANCE"] } },
    select: { id: true, name: true, assetTag: true, facilityId: true },
    orderBy: { name: "asc" },
  });
}

async function nextOrderNumber() {
  const prefix = `WO-${new Date().getFullYear()}-`;
  const count = await prisma.workOrder.count({ where: { orderNumber: { startsWith: prefix } } });
  for (let n = count + 1; n < count + 50; n++) {
    const c = `${prefix}${String(n).padStart(4, "0")}`;
    if (!(await prisma.workOrder.findUnique({ where: { orderNumber: c }, select: { id: true } }))) return c;
  }
  return `${prefix}${Date.now()}`;
}

export async function createWorkOrder(data: {
  title: string;
  description?: string;
  priority: string;
  assignedTo?: string;
  facilityId?: string;
  assetId?: string;
  dueDate?: string;
}): Promise<Result<unknown>> {
  const actor = await getActor();
  const title = (data.title || "").trim();
  if (title.length < 3) return { ok: false, error: "Give the work order a title." };
  if (!["LOW", "MEDIUM", "HIGH", "URGENT"].includes(data.priority)) return { ok: false, error: "Choose a priority." };
  let facilityId = data.facilityId || null;
  const assetId = data.assetId || null;
  if (assetId) {
    const asset = await prisma.asset.findFirst({ where: { id: assetId, tenantId: actor.tenantId }, select: { facilityId: true } });
    if (!asset) return { ok: false, error: "Asset not found." };
    facilityId = facilityId || asset.facilityId; // default to where the asset is
  }
  if (facilityId && !(await prisma.facility.findFirst({ where: { id: facilityId, tenantId: actor.tenantId }, select: { id: true } }))) return { ok: false, error: "Facility not found." };
  if (!facilityId && !assetId) return { ok: false, error: "Link the work order to a facility or an asset." };
  const dueDate = data.dueDate ? new Date(data.dueDate) : null;
  if (dueDate && Number.isNaN(dueDate.getTime())) return { ok: false, error: "Due date is not valid." };

  const row = await prisma.workOrder.create({
    data: {
      tenantId: actor.tenantId,
      ...stampCreate(actor),
      orderNumber: await nextOrderNumber(),
      title,
      description: data.description?.trim() || null,
      priority: data.priority,
      assignedTo: data.assignedTo?.trim() || null,
      facilityId,
      assetId,
      dueDate,
      status: "PENDING",
    },
    include,
  });
  await audit(actor, "CREATE", "WorkOrder", row.id, { orderNumber: row.orderNumber, assetId, facilityId });
  return { ok: true, data: row, message: `Work order ${row.orderNumber} created.` };
}

export async function updateWorkOrderStatus(id: string, status: string): Promise<Result> {
  const actor = await getActor();
  if (!STATUSES.includes(status)) return { ok: false, error: "Choose a valid status." };
  const res = await prisma.workOrder.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status, ...stampUpdate(actor) } });
  if (!res.count) return { ok: false, error: "Work order not found." };
  await audit(actor, "UPDATE", "WorkOrder", id, { status });
  return { ok: true };
}

export async function deleteWorkOrder(id: string): Promise<Result> {
  const actor = await getActor();
  const wo = await prisma.workOrder.findFirst({ where: { id, tenantId: actor.tenantId }, select: { orderNumber: true } });
  if (!wo) return { ok: false, error: "Work order not found." };
  await prisma.workOrder.deleteMany({ where: { id, tenantId: actor.tenantId } });
  await audit(actor, "DELETE", "WorkOrder", id, { orderNumber: wo.orderNumber });
  return { ok: true, message: `Work order ${wo.orderNumber} deleted.` };
}
