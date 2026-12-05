"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export async function getSchoolStructureStats() {
  const tenantId = await requireTenantId();
  const [branches, classes, streams, users, activeTerm, activeYear] = await Promise.all([
    prisma.branch.findMany({ where: { tenantId }, select: { name: true }, orderBy: { name: "asc" } }),
    prisma.class.count({ where: { tenantId } }),
    prisma.stream.count({ where: { tenantId } }),
    prisma.tenantUser.count({ where: { tenantId, user: { status: "ACTIVE" } } }),
    prisma.academicTerm.findFirst({ where: { tenantId, isActiveTerm: true }, include: { academicYear: true } }),
    prisma.academicYear.findFirst({ where: { tenantId, isActiveYear: true } }),
  ]);
  const yearName = activeTerm?.academicYear?.name || activeYear?.name;
  return {
    branches: branches.length,
    branchNames: branches.map((b) => b.name).slice(0, 2).join(" & ") + (branches.length > 2 ? ` +${branches.length - 2}` : ""),
    classes,
    streams,
    users,
    term: activeTerm?.name || "—",
    year: yearName ? `Academic Year ${yearName}` : "No active year",
  };
}

function csvCell(v: any) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportSchoolHierarchy() {
  const tenantId = await requireTenantId();
  const branches = await prisma.branch.findMany({
    where: { tenantId },
    orderBy: { name: "asc" },
    include: {
      classes: {
        orderBy: { name: "asc" },
        include: {
          streams: { orderBy: { name: "asc" }, include: { _count: { select: { enrollments: true } } } },
        },
      },
    },
  });
  const rows = [["Branch", "Branch Status", "Class", "Stream", "Capacity", "Enrolled"]];
  for (const b of branches) {
    if (b.classes.length === 0) rows.push([b.name, b.status, "", "", "", ""]);
    for (const c of b.classes) {
      if (c.streams.length === 0) rows.push([b.name, b.status, c.name, "", "", ""]);
      for (const s of c.streams) rows.push([b.name, b.status, c.name, s.name, String(s.capacity), String(s._count.enrollments)]);
    }
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}
