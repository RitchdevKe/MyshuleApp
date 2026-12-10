import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import EngagementClient from "./EngagementClient";

export default async function EngagementPage() {
  const tenantId = await requireTenantId();
  const [campaigns, events, surveys] = await Promise.all([
    prisma.engagementCampaign.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
    prisma.engagementEvent.findMany({ where: { tenantId }, orderBy: { date: "asc" } }),
    prisma.engagementSurvey.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
  ]);
  return <EngagementClient initialCampaigns={campaigns} initialEvents={events} initialSurveys={surveys} />;
}
