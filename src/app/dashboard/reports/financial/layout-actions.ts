"use server";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export async function getFinancialFilterOptions() {
  const tenantId = await requireTenantId();
  const [years, terms] = await Promise.all([
    prisma.academicYear.findMany({
      where: { tenantId },
      orderBy: { startDate: "desc" },
      select: { id: true, name: true, isActiveYear: true },
    }),
    prisma.academicTerm.findMany({
      where: { tenantId },
      orderBy: { startDate: "desc" },
      select: { id: true, name: true, isActiveTerm: true, academicYearId: true },
    })
  ]);

  return { years, terms };
}
