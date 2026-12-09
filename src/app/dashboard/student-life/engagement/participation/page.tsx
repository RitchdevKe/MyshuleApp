import React from "react";
import { requireTenantId } from "@/lib/tenant";
import { getParticipationData } from "../_lib/data";
import ParticipationClient from "./ParticipationClient";

export default async function EngagementParticipationPage() {
  const tenantId = await requireTenantId();
  const data = await getParticipationData(tenantId);
  return <ParticipationClient {...data} />;
}
