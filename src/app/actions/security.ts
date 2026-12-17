"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { stampUpdate, audit } from "@/lib/ownership";
import { requireAdminActor, errorMessage, readPolicy, writePolicy } from "@/app/dashboard/administration/security/_lib/admin";

async function getConfigValue(name: string, defaultValue: boolean): Promise<boolean> {
  const tenantId = await requireTenantId();
  const policy = await readPolicy(tenantId, name);
  if (!policy) return defaultValue;
  return policy.status === "Active";
}

export async function getSecurityOverview() {
  const tenantId = await requireTenantId();
  const [authConfig, policiesConfig, logsCount, policiesCount] = await Promise.all([
    getAuthConfig(),
    getPoliciesConfig(),
    prisma.auditLog.count({ where: { tenantId, action: { contains: "LOGIN", mode: "insensitive" } } }),
    prisma.securityPolicy.count({ where: { tenantId } }),
  ]);
  const checks = [authConfig.mfaEnabled, policiesConfig.ipWhitelist, policiesConfig.deviceTrust, policiesCount > 0];
  const passed = checks.filter(Boolean).length;
  return {
    score: Math.round((passed / checks.length) * 100),
    mfaEnabled: authConfig.mfaEnabled,
    activeSessionsCount: logsCount,
    issues: checks.length - passed,
  };
}

export async function getAuthConfig() {
  const [mfaEnabled, googleSso, microsoftSso] = await Promise.all([
    getConfigValue("AUTH_MFA_ENABLED", false),
    getConfigValue("AUTH_SSO_GOOGLE", false),
    getConfigValue("AUTH_SSO_MICROSOFT", false),
  ]);
  return { mfaEnabled, googleSso, microsoftSso };
}

export async function saveAuthConfig(config: { mfaEnabled?: boolean; googleSso?: boolean; microsoftSso?: boolean }) {
  const actor = await requireAdminActor();
  const on = (v: boolean) => ({ status: v ? ("Active" as const) : ("Inactive" as const) });
  if (config.mfaEnabled !== undefined) await writePolicy(actor, "AUTH_MFA_ENABLED", on(!!config.mfaEnabled));
  if (config.googleSso !== undefined) await writePolicy(actor, "AUTH_SSO_GOOGLE", on(!!config.googleSso));
  if (config.microsoftSso !== undefined) await writePolicy(actor, "AUTH_SSO_MICROSOFT", on(!!config.microsoftSso));
  return getAuthConfig();
}

export async function getPoliciesConfig() {
  const [ipWhitelist, deviceTrust] = await Promise.all([
    getConfigValue("POLICY_IP_WHITELIST", false),
    getConfigValue("POLICY_DEVICE_TRUST", false),
  ]);
  return { ipWhitelist, deviceTrust };
}

export async function savePoliciesConfig(config: { ipWhitelist?: boolean; deviceTrust?: boolean }) {
  const actor = await requireAdminActor();
  const on = (v: boolean) => ({ status: v ? ("Active" as const) : ("Inactive" as const) });
  if (config.ipWhitelist !== undefined) await writePolicy(actor, "POLICY_IP_WHITELIST", on(!!config.ipWhitelist));
  if (config.deviceTrust !== undefined) await writePolicy(actor, "POLICY_DEVICE_TRUST", on(!!config.deviceTrust));
  return getPoliciesConfig();
}

/** Sign-in events recorded in this school's audit log (the app keeps no server-side session store). */
export async function getRecentSessions() {
  const tenantId = await requireTenantId();
  return prisma.auditLog.findMany({
    where: {
      tenantId,
      OR: [
        { action: { contains: "LOGIN", mode: "insensitive" } },
        { action: { contains: "SIGN_IN", mode: "insensitive" } },
        { action: { contains: "LOGOUT", mode: "insensitive" } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { user: { select: { id: true, email: true } } },
  });
}

export async function getPrivacyRequests() {
  const tenantId = await requireTenantId();
  return prisma.accessRequest.findMany({
    where: { tenantId },
    include: { user: { select: { id: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function handlePrivacyRequest(id: string, action: string): Promise<{ success: boolean; error?: string; status?: string }> {
  try {
    const actor = await requireAdminActor();
    const row = await prisma.accessRequest.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!row) return { success: false, error: "Request not found." };
    if (row.status !== "PENDING") return { success: false, error: `This request is already ${String(row.status).toLowerCase()}.` };
    const status = ["approve", "APPROVED", "RESOLVE", "EXPORT", "DELETE"].includes(action) ? ("APPROVED" as const) : ("REJECTED" as const);
    await prisma.accessRequest.updateMany({
      where: { id, tenantId: actor.tenantId, status: "PENDING" },
      data: { status, resolvedAt: new Date(), ...stampUpdate(actor) },
    });
    await audit(actor, status === "APPROVED" ? "APPROVE" : "REJECT", "AccessRequest", id, { action });
    return { success: true, status };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not update the request.") };
  }
}

export async function getSecurityAuditLogs() {
  const tenantId = await requireTenantId();
  return prisma.auditLog.findMany({
    where: { tenantId },
    include: { user: { select: { id: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}
