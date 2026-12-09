import React from "react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { userNames } from "@/lib/ownership";
import BenefitsClient from "./BenefitsClient";

export const dynamic = "force-dynamic";

export default async function BenefitsPage() {
  const tenantId = await requireTenantId();
  const rows = await prisma.benefit.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
  const names = await userNames(tenantId, rows.map((r) => r.createdById));
  const initialBenefits = rows.map((r) => ({
    id: r.id,
    title: r.title,
    provider: r.provider,
    type: r.type,
    limit: r.limit,
    status: r.status,
    addedBy: r.createdById ? names.get(r.createdById) ?? null : null,
  }));
  return <BenefitsClient initialBenefits={initialBenefits} />;
}
