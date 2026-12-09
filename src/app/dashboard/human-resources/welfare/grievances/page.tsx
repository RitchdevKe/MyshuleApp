import React from "react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import GrievanceClient, { type GrievanceRow } from "./GrievanceClient";

export const dynamic = "force-dynamic";

export default async function GrievancesPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const tenantId = await requireTenantId();
  const sp = await searchParams;

  const [grievances, staffMembers] = await Promise.all([
    prisma.grievance.findMany({
      where: { tenantId },
      include: { staff: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.staff.findMany({
      where: { tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ]);

  // Assignment and resolution notes live in the AuditLog (see actions.ts).
  const events = grievances.length
    ? await prisma.auditLog.findMany({
        where: { tenantId, entityName: "Grievance", action: { in: ["ASSIGN", "RESOLVE", "REOPEN"] }, entityId: { in: grievances.map((g) => g.id) } },
        orderBy: { createdAt: "desc" },
        select: { entityId: true, action: true, details: true, createdAt: true },
      })
    : [];
  const assignee = new Map<string, { id: string; name: string }>();
  const resolution = new Map<string, { note: string; at: string }>();
  for (const e of events) {
    if (!e.entityId) continue;
    const d = (e.details ?? {}) as { assigneeId?: string; assigneeName?: string; resolution?: string };
    if (e.action === "ASSIGN" && !assignee.has(e.entityId) && d.assigneeId) assignee.set(e.entityId, { id: d.assigneeId, name: d.assigneeName ?? "" });
    if (e.action === "RESOLVE" && !resolution.has(e.entityId)) resolution.set(e.entityId, { note: d.resolution ?? "", at: e.createdAt.toISOString() });
  }

  const rows: GrievanceRow[] = grievances.map((g) => ({
    id: g.id,
    isAnonymous: g.isAnonymous,
    // Confidentiality: never send a reporter for anonymous grievances.
    staffId: g.isAnonymous ? null : g.staffId,
    reporter: g.isAnonymous || !g.staff ? null : `${g.staff.firstName} ${g.staff.lastName}`,
    subject: g.subject,
    category: g.category,
    severity: g.severity,
    status: g.status,
    createdAt: g.createdAt.toISOString(),
    assignee: assignee.get(g.id) ?? null,
    resolution: g.status === "Resolved" ? resolution.get(g.id) ?? null : null,
  }));

  return <GrievanceClient initialRows={rows} staffMembers={staffMembers} openNew={sp.new === "1"} />;
}
