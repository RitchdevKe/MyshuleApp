import React from "react";
import PlanClient from "./PlanClient";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export default async function PlanPage() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const tenant = await prisma.tenant.findUnique({
    where: { id: DEFAULT_TENANT_ID }
  });
  
  return <PlanClient tenant={tenant} />;
}
