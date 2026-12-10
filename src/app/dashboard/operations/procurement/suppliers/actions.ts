"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

type SupplierInput = { name: string; contactName?: string; email?: string; phone?: string; address?: string; status?: string };

const include = { purchaseOrders: { select: { totalAmount: true, status: true } } } as const;

export async function getSuppliers() {
  const tenantId = await requireTenantId();
  return prisma.supplier.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, include });
}

function clean(data: SupplierInput) {
  const name = (data.name || "").trim();
  const email = (data.email || "").trim();
  if (name.length < 2) return { error: "Supplier name is required." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  const status = data.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
  return {
    fields: {
      name,
      contactName: data.contactName?.trim() || null,
      email: email || null,
      phone: data.phone?.trim() || null,
      address: data.address?.trim() || null,
      status,
    },
  };
}

async function nameTaken(tenantId: string, name: string, exceptId?: string) {
  return !!(await prisma.supplier.findFirst({
    where: { tenantId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  }));
}

export async function createSupplier(data: SupplierInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = clean(data);
  if (!c.fields) return { ok: false, error: c.error! };
  if (await nameTaken(actor.tenantId, c.fields.name)) return { ok: false, error: "A supplier with this name already exists." };
  const row = await prisma.supplier.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.fields }, include });
  await audit(actor, "CREATE", "Supplier", row.id, { name: row.name });
  return { ok: true, data: row };
}

export async function updateSupplier(id: string, data: SupplierInput): Promise<Result<unknown>> {
  const actor = await getActor();
  const c = clean(data);
  if (!c.fields) return { ok: false, error: c.error! };
  if (await nameTaken(actor.tenantId, c.fields.name, id)) return { ok: false, error: "A supplier with this name already exists." };
  const res = await prisma.supplier.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...c.fields, ...stampUpdate(actor) } });
  if (!res.count) return { ok: false, error: "Supplier not found." };
  await audit(actor, "UPDATE", "Supplier", id, { changed: Object.keys(c.fields) });
  return { ok: true };
}

/** Deletes a supplier with no history; one used on requests/POs/GRNs is deactivated instead. */
export async function deleteSupplier(id: string): Promise<Result<{ archived: boolean }>> {
  const actor = await getActor();
  const s = await prisma.supplier.findFirst({
    where: { id, tenantId: actor.tenantId },
    select: { id: true, name: true, _count: { select: { purchaseOrders: true, grns: true, purchaseRequests: true } } },
  });
  if (!s) return { ok: false, error: "Supplier not found." };
  if (s._count.purchaseOrders || s._count.grns || s._count.purchaseRequests) {
    await prisma.supplier.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "INACTIVE", ...stampUpdate(actor) } });
    await audit(actor, "ARCHIVE", "Supplier", id, { name: s.name, reason: "has purchase history" });
    return { ok: true, data: { archived: true }, message: `${s.name} has purchase history, so it was marked INACTIVE instead of deleted.` };
  }
  await prisma.supplier.deleteMany({ where: { id, tenantId: actor.tenantId } });
  await audit(actor, "DELETE", "Supplier", id, { name: s.name });
  return { ok: true, data: { archived: false }, message: `${s.name} deleted.` };
}
