// Server-side helpers for the Performance actions. Import only from "use server" files.
import prisma from "@/lib/prisma";

export class UserError extends Error {}

export function fail(e: unknown, what: string): { ok: false; error: string } {
  if (e instanceof UserError) return { ok: false, error: e.message };
  console.error(`performance: ${what} failed`, e);
  return { ok: false, error: `Could not ${what}. Please try again.` };
}

export const staffName = (s: { firstName: string; lastName: string }) => `${s.firstName} ${s.lastName}`.trim();

/** Staff of this school that can be appraised / set goals / give feedback (active or on leave). */
export async function activeStaffOptions(tenantId: string) {
  const staff = await prisma.staff.findMany({
    where: { tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
    select: { id: true, firstName: true, lastName: true, jobTitle: true, department: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return staff.map((s) => ({ id: s.id, name: staffName(s), role: s.jobTitle, department: String(s.department) }));
}

/** Loads a staff member of this school or throws a user-facing error. */
export async function staffInTenant(tenantId: string, staffId: string | undefined, label: string, requireActive = false) {
  if (!staffId) throw new UserError(`Choose the ${label}.`);
  const s = await prisma.staff.findFirst({
    where: { id: staffId, tenantId },
    select: { id: true, firstName: true, lastName: true, status: true, jobTitle: true, department: true },
  });
  if (!s) throw new UserError(`The ${label} was not found in this school.`);
  if (requireActive && s.status !== "ACTIVE" && s.status !== "ON_LEAVE") {
    throw new UserError(`The ${label} (${staffName(s)}) is no longer an active staff member.`);
  }
  return s;
}

export const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
