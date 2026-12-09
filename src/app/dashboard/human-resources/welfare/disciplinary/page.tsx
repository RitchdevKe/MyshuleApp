import React from "react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { userNames } from "@/lib/ownership";
import DisciplinaryClient, { type DisciplinaryRow } from "./DisciplinaryClient";

export const dynamic = "force-dynamic";

export default async function DisciplinaryPage() {
  const tenantId = await requireTenantId();
  const [rows, staff] = await Promise.all([
    prisma.disciplinaryAction.findMany({
      where: { tenantId },
      include: { staff: { select: { firstName: true, lastName: true, employeeNumber: true, department: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.staff.findMany({
      where: { tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
      select: { id: true, firstName: true, lastName: true, employeeNumber: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ]);

  // Latest status-change reason per record (kept in the AuditLog).
  const changes = rows.length
    ? await prisma.auditLog.findMany({
        where: { tenantId, entityName: "DisciplinaryAction", action: "STATUS", entityId: { in: rows.map((r) => r.id) } },
        orderBy: { createdAt: "desc" },
        select: { entityId: true, details: true, createdAt: true },
      })
    : [];
  const lastChange = new Map<string, { reason: string; at: string }>();
  for (const c of changes) {
    if (c.entityId && !lastChange.has(c.entityId)) {
      const d = (c.details ?? {}) as { reason?: string };
      lastChange.set(c.entityId, { reason: d.reason ?? "", at: c.createdAt.toISOString() });
    }
  }
  const names = await userNames(tenantId, rows.map((r) => r.createdById));

  const data: DisciplinaryRow[] = rows.map((r) => ({
    id: r.id,
    staffId: r.staffId,
    staffName: `${r.staff.firstName} ${r.staff.lastName}`,
    employeeNumber: r.staff.employeeNumber,
    offense: r.offense,
    action: r.action,
    status: r.status,
    date: r.date.toISOString(),
    addedBy: r.createdById ? names.get(r.createdById) ?? null : null,
    lastReason: lastChange.get(r.id)?.reason ?? null,
  }));

  return <DisciplinaryClient initialRows={data} staffList={staff} />;
}
