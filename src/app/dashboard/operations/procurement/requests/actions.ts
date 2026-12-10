"use server";

import prisma from "@/lib/prisma";
import { getActor, stampUpdate, audit } from "@/lib/ownership";

export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

/** Next PR number for the school, e.g. PR-2026-0007 (requestNumber is globally unique, so the tenant prefix is checked globally). */
async function nextRequestNumber() {
  const prefix = `PR-${new Date().getFullYear()}-`;
  const count = await prisma.purchaseRequest.count({ where: { requestNumber: { startsWith: prefix } } });
  for (let n = count + 1; n < count + 50; n++) {
    const candidate = `${prefix}${String(n).padStart(4, "0")}`;
    if (!(await prisma.purchaseRequest.findUnique({ where: { requestNumber: candidate }, select: { id: true } }))) return candidate;
  }
  return `${prefix}${Date.now()}`;
}

export async function createPurchaseRequest(data: { department: string; description: string; amount: number }): Promise<Result<Record<string, unknown>>> {
  const actor = await getActor();
  const department = (data.department || "").trim();
  const description = (data.description || "").trim();
  const amount = Number(data.amount);
  if (!department) return { ok: false, error: "Department is required." };
  if (description.length < 3) return { ok: false, error: "Describe what is being requested." };
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Estimated cost must be above 0." };

  const row = await prisma.purchaseRequest.create({
    data: {
      tenantId: actor.tenantId,
      createdById: actor.userId, // department column = requesting department, so no stampCreate
      updatedById: actor.userId,
      requestNumber: await nextRequestNumber(),
      department, // requesting department (not the ownership department)
      requestedBy: actor.name,
      description,
      amount,
      status: "PENDING",
    },
  });
  await audit(actor, "CREATE", "PurchaseRequest", row.id, { requestNumber: row.requestNumber, amount });
  return { ok: true, data: { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() } };
}

/** Withdraws a request that has not been decided yet. */
export async function cancelPurchaseRequest(id: string): Promise<Result> {
  const actor = await getActor();
  const res = await prisma.purchaseRequest.updateMany({
    where: { id, tenantId: actor.tenantId, status: "PENDING" },
    data: { status: "CANCELLED", ...stampUpdate(actor) },
  });
  if (!res.count) return { ok: false, error: "Only pending requests can be cancelled." };
  await audit(actor, "CANCEL", "PurchaseRequest", id);
  return { ok: true };
}

