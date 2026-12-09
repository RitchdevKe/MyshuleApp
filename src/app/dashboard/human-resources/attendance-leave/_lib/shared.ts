// Client-safe constants and helpers shared by the Attendance & Leave pages and their server actions.

/** Leave types. "tracked" types draw down a LeaveBalance entitlement; the others are recorded only. */
export const LEAVE_TYPES = [
  { value: "Annual", tracked: true },
  { value: "Sick", tracked: true },
  { value: "Maternity", tracked: true },
  { value: "Paternity", tracked: true },
  { value: "Compassionate", tracked: true },
  { value: "Study", tracked: true },
  { value: "Unpaid", tracked: false },
] as const;

export const TRACKED_LEAVE_TYPES = LEAVE_TYPES.filter((t) => t.tracked).map((t) => t.value as string);

export function isTrackedLeave(type: string) {
  return TRACKED_LEAVE_TYPES.includes(type);
}

export const TIMESHEET_STATUSES = ["Draft", "Submitted", "Approved", "Rejected"] as const;

/** "YYYY-MM-DD" -> Date at UTC midnight (dates are stored as UTC midnight). Returns null when invalid. */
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

/** Working days (Mon-Fri) between two UTC-midnight dates, inclusive. */
export function workingDays(start: Date | string, end: Date | string) {
  const s = new Date(start);
  const e = new Date(end);
  let n = 0;
  for (let d = new Date(s); d <= e; d.setUTCDate(d.getUTCDate() + 1)) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  return n;
}

export function fmtDay(d: Date | string) {
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Pages dispatch this window event after a save so the layout header numbers refresh. */
export const AL_CHANGED = "hr-attendance-leave-changed";
export function notifyChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AL_CHANGED));
}
