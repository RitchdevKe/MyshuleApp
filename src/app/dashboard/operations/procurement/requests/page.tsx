import React from "react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { userNames } from "@/lib/ownership";
import RequestsClient from "./RequestsClient";

export default async function PurchaseRequestsPage() {
  const tenantId = await requireTenantId();
  const rows = await prisma.purchaseRequest.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    select: { id: true, requestNumber: true, department: true, description: true, amount: true, status: true, requestedBy: true, createdAt: true },
  });
  // Older rows stored the requester's user id; show the name instead.
  const names = await userNames(tenantId, rows.map((r) => r.requestedBy));
  return <RequestsClient requests={rows.map((r) => ({ ...r, requestedBy: names.get(r.requestedBy) ?? r.requestedBy, createdAt: r.createdAt.toISOString() }))} />;
}
