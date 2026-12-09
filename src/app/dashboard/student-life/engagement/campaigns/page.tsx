import React from "react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { userNames } from "@/lib/ownership";
import EngagementClient from "./EngagementClient";

export default async function EngagementCampaignsPage() {
  const tenantId = await requireTenantId();

  const [campaigns, events, surveys] = await Promise.all([
    prisma.engagementCampaign.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
    prisma.engagementEvent.findMany({ where: { tenantId }, orderBy: { date: "asc" } }),
    prisma.engagementSurvey.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
  ]);

  const names = await userNames(tenantId, [...campaigns, ...events, ...surveys].map((r) => r.createdById));

  return (
    <EngagementClient
      initialCampaigns={campaigns}
      initialEvents={events}
      initialSurveys={surveys}
      userNames={Object.fromEntries(names)}
    />
  );
}
