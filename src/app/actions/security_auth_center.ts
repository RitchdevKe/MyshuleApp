"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { requireAdminActor, errorMessage, readPolicy, writePolicy } from "@/app/dashboard/administration/security/_lib/admin";

async function getConfigValue(name: string, defaultValue: boolean): Promise<boolean> {
  const tenantId = await requireTenantId();
  const policy = await readPolicy(tenantId, name);
  if (!policy) return defaultValue;
  return policy.status === "Active";
}

async function getConfigStringValue(name: string, defaultValue: string): Promise<string> {
  const tenantId = await requireTenantId();
  const policy = await readPolicy(tenantId, name);
  if (!policy) return defaultValue;
  return policy.description || defaultValue;
}

export async function getAuthCenterConfig() {
  const [mfaEnabled, googleSso, microsoftSso, passwordLength] = await Promise.all([
    getConfigValue("AUTH_MFA_ENABLED", false),
    getConfigValue("AUTH_SSO_GOOGLE", false),
    getConfigValue("AUTH_SSO_MICROSOFT", false),
    getConfigStringValue("AUTH_PASSWORD_LENGTH", "12"),
  ]);
  return { mfaEnabled, googleSso, microsoftSso, passwordLength };
}

export async function saveAuthCenterConfig(config: {
  mfaEnabled?: boolean;
  googleSso?: boolean;
  microsoftSso?: boolean;
  passwordLength?: string | number;
}): Promise<{ success: boolean; error?: string; config?: Awaited<ReturnType<typeof getAuthCenterConfig>> }> {
  try {
    const actor = await requireAdminActor();
    if (config.passwordLength !== undefined) {
      const n = Number(config.passwordLength);
      if (!Number.isInteger(n) || n < 8 || n > 64) return { success: false, error: "Minimum password length must be a whole number from 8 to 64." };
    }
    const on = (v: boolean) => ({ status: v ? ("Active" as const) : ("Inactive" as const) });
    if (config.mfaEnabled !== undefined) await writePolicy(actor, "AUTH_MFA_ENABLED", on(!!config.mfaEnabled));
    if (config.googleSso !== undefined) await writePolicy(actor, "AUTH_SSO_GOOGLE", on(!!config.googleSso));
    if (config.microsoftSso !== undefined) await writePolicy(actor, "AUTH_SSO_MICROSOFT", on(!!config.microsoftSso));
    if (config.passwordLength !== undefined)
      await writePolicy(actor, "AUTH_PASSWORD_LENGTH", { status: "Active", description: String(Number(config.passwordLength)) });
    return { success: true, config: await getAuthCenterConfig() };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not save the authentication settings.") };
  }
}

/** Security posture from this school's saved settings (no invented numbers). */
export async function getCenterSecurityOverview() {
  const tenantId = await requireTenantId();
  const [activePolicies, adminCount, userCount] = await Promise.all([
    prisma.securityPolicy.findMany({ where: { tenantId, status: "Active" } }),
    prisma.tenantUser.count({ where: { tenantId, role: { name: { contains: "admin", mode: "insensitive" } } } }),
    prisma.tenantUser.count({ where: { tenantId } }),
  ]);
  const names = new Set(activePolicies.map((p) => p.name));
  const passwordLength = activePolicies.find((p) => p.name === "AUTH_PASSWORD_LENGTH");
  const mfaEnabled = names.has("AUTH_MFA_ENABLED");
  const checks = [
    { label: "Multi-factor authentication", ok: mfaEnabled },
    { label: "Minimum password length of 12+", ok: !!passwordLength && parseInt(passwordLength.description || "0") >= 12 },
    { label: "IP allow-list", ok: names.has("POLICY_IP_WHITELIST") },
    { label: "Device trust", ok: names.has("POLICY_DEVICE_TRUST") },
    { label: "More than one administrator", ok: adminCount > 1 },
  ];
  const passed = checks.filter((c) => c.ok).length;
  return {
    score: Math.round((passed / checks.length) * 100),
    issues: checks.length - passed,
    checks,
    mfaEnabled,
    adminCount,
    userCount,
    // Kept for older callers; there is no backup monitor, so this is never claimed.
    backupHealthy: false,
  };
}
