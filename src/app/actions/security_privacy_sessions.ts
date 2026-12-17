"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { requireAdminActor, errorMessage, writePolicy } from "@/app/dashboard/administration/security/_lib/admin";

// --- Sessions ---
// Sign-in uses signed 24-hour tokens with no server-side session store, so a single session cannot be
// revoked yet. These actions used to DELETE audit-log rows (destroying the audit trail); they now refuse honestly.
const NO_SESSION_STORE =
  "Session revocation is not available yet: sign-ins use 24-hour tokens and the server keeps no session list. Ask the user to sign out, or change their password.";

export async function revokeSession(_auditLogId: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdminActor();
    return { success: false, error: NO_SESSION_STORE };
  } catch (e) {
    return { success: false, error: errorMessage(e) };
  }
}

export async function revokeAllSessions(): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdminActor();
    return { success: false, error: NO_SESSION_STORE };
  } catch (e) {
    return { success: false, error: errorMessage(e) };
  }
}

// --- Privacy ---
export async function getPrivacySettings() {
  const tenantId = await requireTenantId();
  const policies = await prisma.securityPolicy.findMany({
    where: { tenantId, name: { in: ["PRIVACY_RETENTION", "PRIVACY_TOS_URL", "PRIVACY_POLICY_URL"] } },
  });
  const get = (name: string, defaultVal: string) => policies.find((p) => p.name === name)?.description || defaultVal;
  return {
    retention: get("PRIVACY_RETENTION", "5 Years"),
    tosUrl: get("PRIVACY_TOS_URL", ""),
    privacyUrl: get("PRIVACY_POLICY_URL", ""),
  };
}

const PRIVACY_KEYS = ["PRIVACY_RETENTION", "PRIVACY_TOS_URL", "PRIVACY_POLICY_URL"];

export async function savePrivacySetting(name: string, value: string): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAdminActor();
    if (!PRIVACY_KEYS.includes(name)) return { success: false, error: "Unknown privacy setting." };
    const v = String(value ?? "").trim();
    if (name !== "PRIVACY_RETENTION") {
      if (v && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(v)) return { success: false, error: "Enter a full link starting with http:// or https://" };
    } else if (!v || v.length > 40) {
      return { success: false, error: "Choose a retention period." };
    }
    await writePolicy(actor, name, { status: "Active", description: v }, "PrivacyConfig");
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not save the setting.") };
  }
}
