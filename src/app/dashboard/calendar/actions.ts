"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";

// Calendar events are stored in EngagementEvent, shared with Student Life > Engagement and Communication.
// Only its real columns (name, date, location, rsvps) are written, with the same validation as Engagement.
// Exams, fee due dates and transport trips are read-only here; they are managed in their own modules.

type EventCategory = "exam" | "fee" | "sports" | "holiday" | "meeting" | "academic" | "other";

export interface CalEvent {
  id: string;
  title: string;
  date: string; // "YYYY-MM-DD" in the school's timezone
  endDate?: string;
  location?: string;
  attendees?: string;
  category: EventCategory;
  description?: string;
  /** Only EngagementEvent rows can be edited/deleted from the calendar. */
  editable?: boolean;
  addedBy?: string;
}

export interface CalTerm { name: string; start: string; end: string }

export type CalResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };

function categoryOf(name: string): EventCategory {
  const n = name.toLowerCase();
  if (/(exam|cat\b|test|assessment)/.test(n)) return "exam";
  if (/(fee|payment|finance)/.test(n)) return "fee";
  if (/meeting|association|pta|agm|conference/.test(n)) return "meeting";
  if (/sport|game|match|tournament|athletic/.test(n)) return "sports";
  if (/holiday|break|half.?term|closing|opening day/.test(n)) return "holiday";
  if (/academic|seminar|symposium|trip|tour|science|fair|prize/.test(n)) return "academic";
  return "other";
}

async function schoolDateFormatter(tenantId: string) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } });
  const timeZone = tenant?.timezone || "Africa/Nairobi";
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  } catch {
    fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" });
  }
  return (d: Date) => fmt.format(d);
}

function toCal(evt: { id: string; name: string; date: Date; location: string; rsvps: string; createdById: string | null }, ymd: (d: Date) => string, names: Map<string, string>): CalEvent {
  return {
    id: `eng-${evt.id}`,
    title: evt.name,
    date: ymd(evt.date),
    location: evt.location || undefined,
    attendees: evt.rsvps || undefined,
    category: categoryOf(evt.name),
    editable: true,
    addedBy: evt.createdById ? names.get(evt.createdById) : undefined,
  };
}

export async function getCalendarEvents(): Promise<{ events: CalEvent[]; terms: CalTerm[] }> {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const ymd = await schoolDateFormatter(tenantId);

  const [exams, feeDue, engagement, trips, terms] = await Promise.all([
    prisma.exam.findMany({ where: { tenantId }, select: { id: true, name: true, startDate: true, endDate: true, category: true } }),
    prisma.invoice.groupBy({
      by: ["dueDate"],
      where: { tenantId, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
      _count: { _all: true },
      _sum: { balanceDue: true },
    }),
    prisma.engagementEvent.findMany({ where: { tenantId }, orderBy: { date: "asc" } }),
    prisma.trip.findMany({
      where: { tenantId },
      select: { id: true, date: true, status: true, notes: true, route: { select: { routeName: true } }, vehicle: { select: { registrationNumber: true } } },
    }),
    prisma.academicTerm.findMany({ where: { tenantId }, orderBy: { startDate: "asc" }, select: { name: true, startDate: true, endDate: true } }),
  ]);
  const names = await userNames(tenantId, engagement.map((e) => e.createdById));

  const events: CalEvent[] = [];
  for (const exam of exams) {
    const start = ymd(exam.startDate);
    const end = ymd(exam.endDate);
    events.push({
      id: `exam-${exam.id}`,
      title: exam.name,
      date: start,
      endDate: end !== start ? end : undefined,
      category: "exam",
      description: `${exam.category}${end !== start ? ` (${start} to ${end})` : ""}. Managed in Academics > Examinations.`,
    });
  }
  // One fee event per due date with outstanding invoices (grouped by the school's local date).
  const feeByDay = new Map<string, { count: number; balance: number }>();
  for (const g of feeDue) {
    const day = ymd(g.dueDate);
    const cur = feeByDay.get(day) || { count: 0, balance: 0 };
    cur.count += g._count._all;
    cur.balance += g._sum.balanceDue ?? 0;
    feeByDay.set(day, cur);
  }
  for (const [day, v] of feeByDay) {
    events.push({
      id: `fee-${day}`,
      title: `Fees due: ${v.count} unpaid invoice${v.count === 1 ? "" : "s"}`,
      date: day,
      category: "fee",
      description: `Outstanding balance KES ${Math.round(v.balance).toLocaleString()} on invoices due this day. Managed in Finance.`,
    });
  }
  for (const evt of engagement) events.push(toCal(evt, ymd, names));
  for (const trip of trips) {
    events.push({
      id: `trip-${trip.id}`,
      title: `Trip: ${trip.route?.routeName ?? "Transport route"}`,
      date: ymd(trip.date),
      category: "academic",
      description: `Vehicle ${trip.vehicle?.registrationNumber ?? "-"} · ${trip.status}${trip.notes ? ` · ${trip.notes}` : ""}. Managed in Operations > Transport.`,
    });
  }

  return {
    events,
    terms: terms.map((t) => ({ name: t.name, start: ymd(t.startDate), end: ymd(t.endDate) })),
  };
}

function str(v: unknown) {
  return typeof v === "string" ? v.trim() : "";
}

/** Same rules as Student Life > Engagement events, so both screens accept the same data. */
function parseEvent(input: Record<string, unknown>, existingRsvps?: string) {
  const name = str(input.title);
  const location = str(input.location);
  const dateStr = str(input.date);
  const rsvpsRaw = str(input.attendees);
  const errors: Record<string, string> = {};
  if (!name) errors.title = "Title is required.";
  else if (name.length > 120) errors.title = "Title must be 120 characters or fewer.";
  if (!location) errors.location = "Location is required.";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? new Date(dateStr) : null;
  if (!date || isNaN(date.getTime())) errors.date = "A valid date is required.";
  let rsvps = "0";
  if (rsvpsRaw) {
    const m = rsvpsRaw.match(/^(\d+)(?:\s*\/\s*(\d+))?$/);
    if (existingRsvps !== undefined && rsvpsRaw === existingRsvps) rsvps = existingRsvps; // keep legacy values untouched
    else if (!m) errors.attendees = "RSVPs must be a number, or confirmed/invited like 12/40.";
    else if (m[2] && Number(m[1]) > Number(m[2])) errors.attendees = "Confirmed RSVPs cannot exceed invited.";
    else rsvps = m[2] ? `${m[1]}/${m[2]}` : m[1];
  }
  return { errors, fields: { name, location, date: date as Date, rsvps } };
}

function rawId(id: string) {
  return id.startsWith("eng-") ? id.slice(4) : id;
}

export async function addCalendarEvent(input: Record<string, unknown>): Promise<CalResult<CalEvent>> {
  const { errors, fields } = parseEvent(input);
  if (Object.keys(errors).length) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: errors };
  try {
    const actor = await getActor();
    const row = await prisma.engagementEvent.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "EngagementEvent", row.id, { name: row.name, date: row.date.toISOString(), via: "calendar" });
    const ymd = await schoolDateFormatter(actor.tenantId);
    return { ok: true, data: toCal(row, ymd, new Map([[actor.userId, actor.name]])) };
  } catch (error) {
    console.error("calendar: create event failed", error);
    return { ok: false, error: "Could not save the event. Please try again." };
  }
}

export async function updateCalendarEvent(id: string, input: Record<string, unknown>): Promise<CalResult<CalEvent>> {
  try {
    const actor = await getActor();
    const existing = await prisma.engagementEvent.findFirst({ where: { id: rawId(id), tenantId: actor.tenantId } });
    if (!existing) return { ok: false, error: "Event not found. Only school events (not exams, fees or trips) can be edited here." };
    const { errors, fields } = parseEvent(input, existing.rsvps);
    if (Object.keys(errors).length) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: errors };
    const res = await prisma.engagementEvent.updateMany({ where: { id: existing.id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) return { ok: false, error: "Event not found." };
    await audit(actor, "UPDATE", "EngagementEvent", existing.id, { name: fields.name, via: "calendar" });
    const row = await prisma.engagementEvent.findFirst({ where: { id: existing.id, tenantId: actor.tenantId } });
    const ymd = await schoolDateFormatter(actor.tenantId);
    const names = await userNames(actor.tenantId, [row?.createdById]);
    return { ok: true, data: toCal(row!, ymd, names) };
  } catch (error) {
    console.error("calendar: update event failed", error);
    return { ok: false, error: "Could not update the event. Please try again." };
  }
}

export async function deleteCalendarEvent(id: string): Promise<CalResult<string>> {
  try {
    const actor = await getActor();
    const row = await prisma.engagementEvent.findFirst({ where: { id: rawId(id), tenantId: actor.tenantId }, select: { id: true, name: true } });
    if (!row) return { ok: false, error: "Event not found." };
    const res = await prisma.engagementEvent.deleteMany({ where: { id: row.id, tenantId: actor.tenantId } });
    if (res.count === 0) return { ok: false, error: "Event not found." };
    await audit(actor, "DELETE", "EngagementEvent", row.id, { name: row.name, via: "calendar" });
    return { ok: true, data: id };
  } catch (error) {
    console.error("calendar: delete event failed", error);
    return { ok: false, error: "Could not delete the event. Please try again." };
  }
}
