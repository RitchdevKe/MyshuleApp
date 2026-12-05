import React from "react";
import UpgradesClient from "./UpgradesClient";
import { getAvailablePlans } from "@/app/actions/subscription";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export default async function UpgradesPage() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const plans = await getAvailablePlans();
  const tenant = await prisma.tenant.findUnique({
    where: { id: DEFAULT_TENANT_ID }
  });
  return <UpgradesClient plans={plans} currentPlan={tenant?.subscriptionPlan || "Free"} />;
}
