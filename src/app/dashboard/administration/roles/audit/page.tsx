import React from "react";
import AuditClient from "./AuditClient";
import { getRoleAuditLogs } from "@/app/actions/rolesAndPermissions";

export default async function AuditPage() {
  const auditLogs = await getRoleAuditLogs();
  return <AuditClient initialLogs={auditLogs} />;
}
