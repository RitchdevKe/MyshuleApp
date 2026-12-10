"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";
import { userNames } from "@/lib/ownership";

export async function getPendingApprovals() {
  const tenantId = await requireTenantId();
  const rows = await prisma.purchaseRequest.findMany({
    where: { tenantId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
  });
  const names = await userNames(tenantId, rows.map((r) => r.requestedBy));
  return rows.map((r) => ({ ...r, requestedBy: names.get(r.requestedBy) ?? r.requestedBy }));
}

async function decide(id: string, status: "APPROVED" | "REJECTED") {
  const actor = await getActor();
  // Only a pending request of this school can be decided (no double approval).
  const res = await prisma.purchaseRequest.updateMany({
    where: { id, tenantId: actor.tenantId, status: "PENDING" },
    data: { status, ...stampUpdate(actor) },
  });
  if (res.count) await audit(actor, status === "APPROVED" ? "APPROVE" : "REJECT", "PurchaseRequest", id);
  revalidatePath("/dashboard/operations/procurement/approvals");
  revalidatePath("/dashboard/operations/procurement/requests");
}

export async function approveRequest(id: string) {
  await decide(id, "APPROVED");
}

export async function rejectRequest(id: string) {
  await decide(id, "REJECTED");
}

export async function getApprovalStats() {
  const tenantId = await requireTenantId();
  const [pending, approved, rejected] = await Promise.all([
    prisma.purchaseRequest.count({ where: { tenantId, status: "PENDING" } }),
    prisma.purchaseRequest.count({ where: { tenantId, status: "APPROVED" } }),
    prisma.purchaseRequest.count({ where: { tenantId, status: "REJECTED" } }),
  ]);
  return { pending, approved, rejected };
}
