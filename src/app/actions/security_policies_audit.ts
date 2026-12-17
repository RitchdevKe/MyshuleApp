"use server";

import prisma from "@/lib/prisma";
import { headers } from "next/headers";
import { clientIp, ipInRanges } from "@/lib/signin-security";
import { requireTenantId } from "@/lib/tenant";
import { stampCreate, audit } from "@/lib/ownership";
import { requireAdminActor, errorMessage, readPolicy, writePolicy } from "@/app/dashboard/administration/security/_lib/admin";

// --- POLICIES ACTIONS ---

const IPV4_CIDR = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}(\/(3[0-2]|[12]?\d))?$/;

export async function getExtendedPoliciesConfig() {
  const tenantId = await requireTenantId();
  const [ip, device, timeout, ipRangesPolicies] = await Promise.all([
    readPolicy(tenantId, "POLICY_IP_WHITELIST"),
    readPolicy(tenantId, "POLICY_DEVICE_TRUST"),
    readPolicy(tenantId, "POLICY_IDLE_TIMEOUT"),
    prisma.securityPolicy.findMany({ where: { tenantId, scope: "IP_RANGE" }, orderBy: { createdAt: "asc" } }),
  ]);
  return {
    ipWhitelist: ip?.status === "Active",
    deviceTrust: device?.status === "Active",
    idleSessionTimeout: timeout?.description || "30",
    ipRanges: ipRangesPolicies.map((p) => p.name),
  };
}

export async function saveExtendedPoliciesConfig(config: {
  ipWhitelist?: boolean;
  deviceTrust?: boolean;
  idleSessionTimeout?: string;
  ipRanges?: string[];
}): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAdminActor();
    if (config.idleSessionTimeout !== undefined) {
      const n = Number(config.idleSessionTimeout);
      if (!Number.isInteger(n) || n < 5 || n > 1440) return { success: false, error: "Idle timeout must be 5 to 1440 minutes." };
    }
    let ranges: string[] | undefined;
    if (config.ipRanges !== undefined) {
      ranges = [...new Set(config.ipRanges.map((r) => String(r).trim()).filter(Boolean))];
      const bad = ranges.find((r) => !IPV4_CIDR.test(r));
      if (bad) return { success: false, error: `"${bad}" is not a valid IPv4 address or CIDR range.` };
    }
    const current = await getExtendedPoliciesConfig();
    const effectiveRanges = ranges ?? current.ipRanges;
    const effectiveWhitelist = config.ipWhitelist ?? current.ipWhitelist;
    if (effectiveWhitelist && effectiveRanges.length === 0)
      return { success: false, error: "Add at least one allowed IP range before turning on the IP allow-list." };
    if (effectiveWhitelist) {
      // Never let an admin lock themselves (and the school) out from where they are now.
      const myIp = clientIp(await headers());
      if (!ipInRanges(myIp, effectiveRanges))
        return { success: false, error: `Your current address (${myIp || "unknown"}) is not in the allowed ranges, so saving this would lock you out. Add it first.` };
    }

    const on = (v: boolean) => ({ status: v ? ("Active" as const) : ("Inactive" as const) });
    if (config.ipWhitelist !== undefined) await writePolicy(actor, "POLICY_IP_WHITELIST", on(!!config.ipWhitelist));
    if (config.deviceTrust !== undefined) await writePolicy(actor, "POLICY_DEVICE_TRUST", on(!!config.deviceTrust));
    if (config.idleSessionTimeout !== undefined)
      await writePolicy(actor, "POLICY_IDLE_TIMEOUT", { status: "Active", description: String(Number(config.idleSessionTimeout)) });

    if (ranges !== undefined) {
      const before = current.ipRanges;
      const changed = before.length !== ranges.length || before.some((r, i) => r !== ranges![i]);
      if (changed) {
        await prisma.$transaction([
          prisma.securityPolicy.deleteMany({ where: { tenantId: actor.tenantId, scope: "IP_RANGE" } }),
          prisma.securityPolicy.createMany({
            data: ranges.map((ip) => ({ tenantId: actor.tenantId, ...stampCreate(actor), name: ip, scope: "IP_RANGE", status: "Active" })),
          }),
        ]);
        await audit(actor, "UPDATE", "SecurityPolicy", null, { name: "IP_RANGES", from: before, to: ranges });
      }
    }
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not save the policies.") };
  }
}

// --- AUDIT ACTIONS ---

export async function getFilteredAuditLogs(query: string, filterState: string) {
  const tenantId = await requireTenantId();
  const q = String(query ?? "").trim();
  const failed = [{ action: { contains: "fail", mode: "insensitive" as const } }, { action: { contains: "error", mode: "insensitive" as const } }];
  return prisma.auditLog.findMany({
    where: {
      tenantId,
      ...(q && {
        OR: [
          { action: { contains: q, mode: "insensitive" } },
          { entityName: { contains: q, mode: "insensitive" } },
          { user: { email: { contains: q, mode: "insensitive" } } },
        ],
      }),
      ...(filterState === "failed" && { AND: [{ OR: failed }] }),
      ...(filterState === "success" && { NOT: failed }),
    },
    include: { user: { select: { id: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function logAuditExport(): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAdminActor();
    await audit(actor, "EXPORT_LOGS", "AuditLog", null, {});
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not record the export.") };
  }
}
