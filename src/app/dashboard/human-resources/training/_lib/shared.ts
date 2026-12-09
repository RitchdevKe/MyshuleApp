// Client-safe constants and helpers shared by the Training pages and src/app/actions/hr/training.ts.

export const PROGRAM_STATUSES = ["Draft", "Upcoming", "Active", "Completed", "Cancelled"] as const;
export type ProgramStatus = (typeof PROGRAM_STATUSES)[number];

/**
 * A training request for one of the school's own programmes is stored with this provider value and the
 * programme's title as courseTitle (TrainingRequest has no programId column yet). Approved requests of this
 * kind are the programme's enrolment.
 */
export const INTERNAL_PROVIDER = "Internal programme";

/** Certifications expiring within this many days are flagged "Expiring soon". */
export const EXPIRING_SOON_DAYS = 60;

/** "YYYY-MM-DD" -> Date at UTC midnight. Returns null when invalid. */
export function parseDay(s: string | null | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
}

export function dayString(d: Date | string) {
  return new Date(d).toISOString().slice(0, 10);
}

/** Today in Nairobi (UTC+3) as "YYYY-MM-DD". */
export function todayString() {
  return new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
}

export function fmtDay(d: Date | string | null | undefined) {
  if (!d) return "-";
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function fmtKes(n: number) {
  return n === 0 ? "Free" : `KES ${n.toLocaleString("en-KE", { maximumFractionDigits: 2 })}`;
}

/** Display state of a certification from its stored status and expiry date. */
export function certState(status: string, expiry: string | null, today = todayString()): "Active" | "Expiring soon" | "Expired" | "Revoked" {
  if (status === "Revoked") return "Revoked";
  if (!expiry) return "Active";
  const e = expiry.slice(0, 10);
  if (e < today) return "Expired";
  const soon = new Date(`${today}T00:00:00.000Z`);
  soon.setUTCDate(soon.getUTCDate() + EXPIRING_SOON_DAYS);
  return e <= soon.toISOString().slice(0, 10) ? "Expiring soon" : "Active";
}

/** Pages dispatch this window event after a save so the layout header numbers refresh. */
export const TRAINING_CHANGED = "hr-training-changed";
export function notifyChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TRAINING_CHANGED));
}
