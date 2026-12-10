import React from "react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import IssueClient from "./IssueClient";

export default async function StockIssuesPage() {
  const tenantId = await requireTenantId();
  const [issues, stores, items, staff, balances] = await Promise.all([
    prisma.stockIssue.findMany({
      where: { tenantId },
      include: { item: { select: { name: true, unit: true } }, store: { select: { name: true } } },
      orderBy: { date: "desc" },
    }),
    prisma.store.findMany({ where: { tenantId, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.inventoryItem.findMany({ where: { tenantId, status: "ACTIVE" }, select: { id: true, name: true, unit: true }, orderBy: { name: "asc" } }),
    prisma.staff.findMany({ where: { tenantId, status: "ACTIVE" }, select: { firstName: true, lastName: true, department: true }, orderBy: { firstName: "asc" } }),
    prisma.inventoryBalance.findMany({ where: { tenantId }, select: { storeId: true, itemId: true, quantity: true } }),
  ]);
  return (
    <IssueClient
      issues={issues}
      stores={stores}
      items={items}
      staff={staff.map((s) => ({ name: `${s.firstName} ${s.lastName}`, department: s.department ?? "" }))}
      balances={balances}
    />
  );
}
