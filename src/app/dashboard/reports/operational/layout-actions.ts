"use server";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export async function getOperationalFilterOptions() {
  const tenantId = await requireTenantId();
  const branches = await prisma.branch.findMany({
    where: { tenantId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return { branches };
}
