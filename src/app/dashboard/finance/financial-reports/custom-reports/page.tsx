import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import CustomReportsClient from "./client";

export const dynamic = "force-dynamic";

export default async function CustomReportsPage() {
  const { tenantId } = await getActor();
  const reports = await prisma.customReport.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
  const names = await userNames(tenantId, reports.map((r) => r.createdById));
  return (
    <CustomReportsClient
      initialReports={reports.map((r) => ({
        id: r.id, name: r.name, description: r.description, config: r.config as { source?: string; range?: string },
        createdAt: r.createdAt.toISOString(), addedBy: (r.createdById && names.get(r.createdById)) || r.createdBy || null,
      }))}
    />
  );
}
