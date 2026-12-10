"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

type POInput = { poNumber: string; requestId: string; supplierId: string; totalAmount: number; status: string; expectedDate?: string };

const STATUSES = ["DRAFT", "SENT", "ISSUED", "PARTIALLY_FULFILLED", "COMPLETED", "CANCELLED"];
const include = { supplier: true, request: true, _count: { select: { grns: true } } } as const;

export async function getPurchaseOrders() {
  const tenantId = await requireTenantId();
  return prisma.purchaseOrder.findMany({ where: { tenantId }, include, orderBy: { createdAt: "desc" } });
}

/** Requests a PO can be raised against (approved ones). */
export async function getPurchaseRequests() {
  const tenantId = await requireTenantId();
  return prisma.purchaseRequest.findMany({ where: { tenantId, status: "APPROVED" }, orderBy: { createdAt: "desc" } });
}

export async function getSuppliers() {
  const tenantId = await requireTenantId();
  return prisma.supplier.findMany({ where: { tenantId }, orderBy: { name: "asc" } });
}

async function validate(tenantId: string, data: POInput, exceptId?: string) {
  const poNumber = (data.poNumber || "").trim();
  const amount = Number(data.totalAmount);
  if (!poNumber) return "PO number is required.";
  if (!STATUSES.includes(data.status)) return "Choose a valid status.";
  if (!Number.isFinite(amount) || amount <= 0) return "Total amount must be above 0.";
  if (data.expectedDate && Number.isNaN(new Date(data.expectedDate).getTime())) return "Expected date is not valid.";
  const [req, sup, dup] = await Promise.all([
    prisma.purchaseRequest.findFirst({ where: { id: data.requestId || "", tenantId }, select: { status: true, requestNumber: true } }),
    prisma.supplier.findFirst({ where: { id: data.supplierId || "", tenantId }, select: { status: true } }),
    prisma.purchaseOrder.findFirst({ where: { poNumber, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } }),
  ]);
  if (!req) return "Choose the purchase request this order is for.";
  if (!exceptId && req.status !== "APPROVED") return `Request ${req.requestNumber} is ${req.status.toLowerCase()}; only approved requests can be ordered.`;
  if (!sup) return "Choose a supplier.";
  if (!exceptId && sup.status !== "ACTIVE") return "That supplier is inactive.";
  if (dup) return `PO number ${poNumber} is already used.`;
  return null;
}

export async function createPurchaseOrder(data: POInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const err = await validate(actor.tenantId, data);
  if (err) return { ok: false, error: err };
  const row = await prisma.purchaseOrder.create({
    data: {
      tenantId: actor.tenantId,
      ...stampCreate(actor),
      poNumber: data.poNumber.trim(),
      requestId: data.requestId,
      supplierId: data.supplierId,
      totalAmount: Number(data.totalAmount),
      status: data.status,
      deliveryDate: data.expectedDate ? new Date(data.expectedDate) : null,
    },
    include,
  });
  await audit(actor, "CREATE", "PurchaseOrder", row.id, { poNumber: row.poNumber, totalAmount: row.totalAmount });
  return { ok: true, data: row };
}

export async function updatePurchaseOrder(id: string, data: POInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const po = await prisma.purchaseOrder.findFirst({ where: { id, tenantId: actor.tenantId }, include: { _count: { select: { grns: true } } } });
  if (!po) return { ok: false, error: "Purchase order not found." };
  const err = await validate(actor.tenantId, data, id);
  if (err) return { ok: false, error: err };
  if (po._count.grns && (po.supplierId !== data.supplierId || po.requestId !== data.requestId || po.totalAmount !== Number(data.totalAmount)))
    return { ok: false, error: "Goods have already been received on this PO, so its supplier, request and amount can no longer change." };
  await prisma.purchaseOrder.updateMany({
    where: { id, tenantId: actor.tenantId },
    data: {
      poNumber: data.poNumber.trim(),
      requestId: data.requestId,
      supplierId: data.supplierId,
      totalAmount: Number(data.totalAmount),
      status: data.status,
      deliveryDate: data.expectedDate ? new Date(data.expectedDate) : null,
      ...stampUpdate(actor),
    },
  });
  await audit(actor, "UPDATE", "PurchaseOrder", id, { status: data.status, totalAmount: Number(data.totalAmount) });
  const row = await prisma.purchaseOrder.findFirst({ where: { id, tenantId: actor.tenantId }, include });
  return { ok: true, data: row };
}

export async function deletePurchaseOrder(id: string): Promise<Result> {
  const actor = await getActor();
  const po = await prisma.purchaseOrder.findFirst({ where: { id, tenantId: actor.tenantId }, include: { _count: { select: { grns: true } } } });
  if (!po) return { ok: false, error: "Purchase order not found." };
  if (po._count.grns) return { ok: false, error: "Goods have been received on this PO. Cancel it instead of deleting it." };
  await prisma.purchaseOrder.deleteMany({ where: { id, tenantId: actor.tenantId } });
  await audit(actor, "DELETE", "PurchaseOrder", id, { poNumber: po.poNumber });
  return { ok: true };
}
