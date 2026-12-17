import React from "react";
import AISettingsClient from "./ai-settings-client";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export default async function AISettingsPage() {
  const tenantId = await requireTenantId();

  const logs = await prisma.aIAuditLog.findMany({
    where: { tenantId: tenantId },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { user: { select: { email: true } } }
  });

  const kbDocs = await prisma.aIKnowledgeBase.findMany({
    where: { tenantId: tenantId },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="flex-1 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">AI Agent Configuration</h2>
          <p className="text-muted-foreground">
            Manage permissions, view audit logs, and train the AI knowledge base.
          </p>
        </div>
      </div>
      
      <AISettingsClient initialLogs={logs} initialKb={kbDocs} />
    </div>
  );
}
