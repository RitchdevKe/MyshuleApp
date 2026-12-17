"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export async function getAcademicFilterOptions() {
  const tenantId = await requireTenantId();
  const [years, terms, classes] = await Promise.all([
    prisma.academicYear.findMany({
      where: { tenantId },
      orderBy: { startDate: "desc" },
      select: { id: true, name: true, isActiveYear: true },
    }),
    prisma.academicTerm.findMany({
      where: { tenantId },
      orderBy: { startDate: "desc" },
      select: { id: true, name: true, isActiveTerm: true, academicYearId: true },
    }),
    prisma.class.findMany({
      where: { tenantId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return { years, terms, classes };
}
