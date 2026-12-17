import prisma from "@/lib/prisma";

/**
 * Sign-in rules a school has saved in Administration > Security (SecurityPolicy rows).
 * A rule is enforced only once the school has saved it: no row means no restriction.
 */
export type SignInPolicy = {
  ipAllowList: string[] | null; // null = allow-list off
  idleMinutes: number | null; // null = no idle timeout
  minPasswordLength: number;
};

const DEFAULT_MIN_PASSWORD = 12;

export async function loadSignInPolicy(tenantId: string): Promise<SignInPolicy> {
  const rows = await prisma.securityPolicy.findMany({
    where: {
      tenantId,
      OR: [
        { name: { in: ["POLICY_IP_WHITELIST", "POLICY_IDLE_TIMEOUT", "AUTH_PASSWORD_LENGTH"] } },
        { scope: "IP_RANGE", status: "Active" },
      ],
    },
    select: { name: true, status: true, scope: true, description: true },
  });
  const byName = (n: string) => rows.find((r) => r.scope !== "IP_RANGE" && r.name === n);
  const ranges = rows.filter((r) => r.scope === "IP_RANGE").map((r) => r.name);

  const ipOn = byName("POLICY_IP_WHITELIST")?.status === "Active" && ranges.length > 0;

  const idleRow = byName("POLICY_IDLE_TIMEOUT");
  const idle = idleRow?.status === "Active" ? Number(idleRow.description) : NaN;

  const lenRow = byName("AUTH_PASSWORD_LENGTH");
  const len = lenRow?.status === "Active" ? Number(lenRow.description) : NaN;

  return {
    ipAllowList: ipOn ? ranges : null,
    idleMinutes: Number.isInteger(idle) && idle >= 5 && idle <= 1440 ? idle : null,
    minPasswordLength: Number.isInteger(len) && len >= 8 && len <= 64 ? len : DEFAULT_MIN_PASSWORD,
  };
}

/** The caller's IP as nginx passes it (X-Real-IP, else the first X-Forwarded-For hop). */
export function clientIp(headers: Headers): string | null {
  const raw = headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",")[0] || "";
  const ip = raw.trim().replace(/^::ffff:/, "");
  return ip || null;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

/** True when `ip` is one of the IPv4 addresses / CIDR ranges in `ranges`. */
export function ipInRanges(ip: string | null, ranges: string[]): boolean {
  if (!ip) return false;
  const addr = ipv4ToInt(ip);
  if (addr === null) return false;
  return ranges.some((range) => {
    const [base, bitsRaw] = range.split("/");
    const baseInt = ipv4ToInt(base);
    if (baseInt === null) return false;
    const bits = bitsRaw === undefined ? 32 : Number(bitsRaw);
    if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
    if (bits === 0) return true;
    const block = 2 ** (32 - bits);
    return Math.floor(addr / block) === Math.floor(baseInt / block);
  });
}
