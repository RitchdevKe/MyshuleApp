"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";

const PATHS = [
  "/dashboard/academics/scheduling",
  "/dashboard/academics/scheduling/periods",
  "/dashboard/academics/scheduling/timetables",
  "/dashboard/academics/scheduling/events",
  "/dashboard/timetable",
  "/dashboard/academics/curriculum/learning-areas",
];
const revalidateScheduling = () => PATHS.forEach((p) => revalidatePath(p));

type Result = { success: boolean; error?: string; id?: string; count?: number };

const PERIOD_TYPES = ["LESSON", "BREAK", "LUNCH", "ASSEMBLY", "OTHER"];
const EVENT_TYPES = ["Academic", "Sports", "Cultural", "Meeting", "Holiday", "Other"];
const EVENT_STATUSES = ["SCHEDULED", "CANCELLED", "COMPLETED"];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Today's date (YYYY-MM-DD) and ISO weekday (1 = Monday) in the school's timezone. */
async function schoolToday(tenantId: string) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } });
  const timeZone = tenant?.timezone || "Africa/Nairobi";
  let iso: string;
  try {
    iso = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    iso = new Date().toISOString().slice(0, 10);
  }
  const weekday = ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  return { iso, weekday };
}

async function resolveTermId(tenantId: string, termId?: string | null) {
  if (termId) {
    const t = await prisma.academicTerm.findFirst({ where: { id: termId, tenantId }, select: { id: true } });
    if (t) return t.id;
  }
  const active = await prisma.academicTerm.findFirst({ where: { tenantId, isActiveTerm: true }, select: { id: true } });
  if (active) return active.id;
  const latest = await prisma.academicTerm.findFirst({ where: { tenantId }, orderBy: { startDate: "desc" }, select: { id: true } });
  return latest?.id || null;
}

// ─── Periods & bells ────────────────────────────────────────────────────────

export async function getPeriods() {
  const tenantId = await requireTenantId();
  return prisma.period.findMany({
    where: { tenantId },
    orderBy: [{ startTime: "asc" }, { name: "asc" }],
    include: { _count: { select: { slots: true } } },
  });
}

type PeriodInput = { name: string; startTime: string; endTime: string; type: string };

async function cleanPeriod(tenantId: string, input: PeriodInput, excludeId?: string) {
  const name = String(input.name || "").trim();
  if (!name) return { error: "Period name is required." };
  if (name.length > 40) return { error: "Keep the period name under 40 characters." };
  if (!TIME_RE.test(input.startTime || "") || !TIME_RE.test(input.endTime || "")) return { error: "Enter start and end times as HH:MM." };
  if (toMin(input.endTime) <= toMin(input.startTime)) return { error: "The end time must be after the start time." };
  const type = PERIOD_TYPES.includes(input.type) ? input.type : null;
  if (!type) return { error: "Choose a period type." };
  const others = await prisma.period.findMany({
    where: { tenantId, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { name: true, startTime: true, endTime: true },
  });
  const clash = others.find((o) => toMin(o.startTime) < toMin(input.endTime) && toMin(o.endTime) > toMin(input.startTime));
  if (clash) return { error: `${name} overlaps ${clash.name} (${clash.startTime}–${clash.endTime}).` };
  return { data: { name, startTime: input.startTime, endTime: input.endTime, type, sortOrder: toMin(input.startTime) } };
}

export async function createPeriod(input: PeriodInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const v = await cleanPeriod(tenantId, input);
    if ("error" in v) return { success: false, error: v.error };
    const p = await prisma.period.create({ data: { tenantId, ...v.data! } });
    revalidateScheduling();
    return { success: true, id: p.id };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "A period with that name already exists." };
    console.error("createPeriod error:", error);
    return { success: false, error: "Failed to create the period." };
  }
}

export async function updatePeriod(id: string, input: PeriodInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const existing = await prisma.period.findFirst({ where: { id, tenantId }, include: { _count: { select: { slots: true } } } });
    if (!existing) return { success: false, error: "Period not found." };
    const v = await cleanPeriod(tenantId, input, id);
    if ("error" in v) return { success: false, error: v.error };
    if (existing._count.slots > 0 && v.data!.type !== "LESSON") {
      return { success: false, error: `${existing.name} has ${existing._count.slots} timetabled lesson(s). Clear them before making it a non-teaching period.` };
    }
    await prisma.period.update({ where: { id }, data: v.data! });
    revalidateScheduling();
    return { success: true };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "A period with that name already exists." };
    console.error("updatePeriod error:", error);
    return { success: false, error: "Failed to update the period." };
  }
}

export async function deletePeriod(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const existing = await prisma.period.findFirst({ where: { id, tenantId }, include: { _count: { select: { slots: true } } } });
    if (!existing) return { success: false, error: "Period not found." };
    if (existing._count.slots > 0) {
      return { success: false, error: `Cannot delete ${existing.name}: ${existing._count.slots} timetabled lesson(s) use it.` };
    }
    await prisma.period.delete({ where: { id } });
    revalidateScheduling();
    return { success: true };
  } catch (error) {
    console.error("deletePeriod error:", error);
    return { success: false, error: "Failed to delete the period." };
  }
}

/** Builds the day's periods from Settings > Academic > Timetable. Only runs when no periods exist yet. */
export async function generatePeriodsFromSettings(): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    if ((await prisma.period.count({ where: { tenantId } })) > 0) {
      return { success: false, error: "Periods already exist. Edit them here, or delete them all before generating again." };
    }
    const s = await prisma.academicSettings.findUnique({ where: { tenantId } });
    const start = TIME_RE.test(s?.schoolStartTime || "") ? toMin(s!.schoolStartTime) : 8 * 60;
    const lessons = Math.min(Math.max(s?.periodsPerDay ?? 8, 1), 14);
    const dur = Math.min(Math.max(s?.periodDurationMinutes ?? 40, 10), 120);
    const configured = (Array.isArray(s?.breakSlots) ? (s!.breakSlots as any[]) : [])
      .filter((b) => b && TIME_RE.test(b.startTime || "") && Number(b.durationMinutes) > 0)
      .map((b) => ({ label: String(b.label || "Break").slice(0, 40), start: toMin(b.startTime), dur: Number(b.durationMinutes) }))
      .sort((a, b) => a.start - b.start);

    const rows: { name: string; startTime: string; endTime: string; type: string; sortOrder: number }[] = [];
    let cursor = start;
    const used = new Set<string>();
    const add = (name: string, type: string, length: number) => {
      let n = name, i = 2;
      while (used.has(n.toLowerCase())) n = `${name} ${i++}`;
      used.add(n.toLowerCase());
      rows.push({ name: n, startTime: toTime(cursor), endTime: toTime(cursor + length), type, sortOrder: cursor });
      cursor += length;
    };
    let b = 0;
    for (let i = 1; i <= lessons; i++) {
      while (configured.length && b < configured.length && configured[b].start <= cursor) {
        const br = configured[b++];
        add(br.label, /lunch/i.test(br.label) ? "LUNCH" : "BREAK", br.dur);
      }
      if (!configured.length && i === 4) add("Break", "BREAK", 30);
      if (!configured.length && i === 7) add("Lunch", "LUNCH", 60);
      add(`Period ${i}`, "LESSON", dur);
    }
    if (cursor >= 24 * 60) return { success: false, error: "The school day in settings runs past midnight. Check the timetable settings." };
    await prisma.period.createMany({ data: rows.map((r) => ({ tenantId, ...r })) });
    revalidateScheduling();
    return { success: true, count: rows.length };
  } catch (error) {
    console.error("generatePeriodsFromSettings error:", error);
    return { success: false, error: "Failed to generate periods." };
  }
}

// ─── Timetables ─────────────────────────────────────────────────────────────

export async function getTimetableEditorData(termId?: string | null) {
  const tenantId = await requireTenantId();
  const selectedTermId = await resolveTermId(tenantId, termId);
  const [years, periods, streams, subjects, staff, slots] = await Promise.all([
    prisma.academicYear.findMany({
      where: { tenantId },
      orderBy: { startDate: "desc" },
      select: { name: true, terms: { orderBy: { startDate: "asc" }, select: { id: true, name: true, isActiveTerm: true } } },
    }),
    prisma.period.findMany({ where: { tenantId }, orderBy: [{ startTime: "asc" }] }),
    prisma.stream.findMany({
      where: { tenantId },
      orderBy: [{ class: { name: "asc" } }, { name: "asc" }],
      select: { id: true, name: true, class: { select: { name: true } } },
    }),
    prisma.subject.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }),
    prisma.staff.findMany({
      where: { tenantId, status: "ACTIVE" },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true },
    }),
    selectedTermId
      ? prisma.timetableSlot.findMany({
          where: { tenantId, academicTermId: selectedTermId },
          select: { id: true, streamId: true, dayOfWeek: true, periodId: true, subjectId: true, staffId: true, room: true },
        })
      : Promise.resolve([]),
  ]);
  const allocations = await prisma.subjectAllocation.findMany({
    where: { tenantId },
    select: { streamId: true, subjectId: true, staffId: true },
  });
  return {
    terms: years.flatMap((y) => y.terms.map((t) => ({ ...t, label: `${t.name} ${y.name}` }))),
    selectedTermId,
    periods,
    streams: streams.map((s) => ({ id: s.id, name: `${s.class.name} ${s.name}` })),
    subjects,
    staff: staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}` })),
    slots,
    allocations,
  };
}

type SlotInput = {
  academicTermId: string;
  streamId: string;
  dayOfWeek: number;
  periodId: string;
  subjectId: string;
  staffId?: string | null;
  room?: string | null;
};

export async function saveTimetableSlot(input: SlotInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const day = Number(input.dayOfWeek);
    if (!Number.isInteger(day) || day < 1 || day > 6) return { success: false, error: "Choose a school day." };
    const room = String(input.room || "").trim().slice(0, 40) || null;
    const staffId = input.staffId || null;
    const [term, stream, period, subject, staff] = await Promise.all([
      prisma.academicTerm.findFirst({ where: { id: input.academicTermId, tenantId }, select: { id: true } }),
      prisma.stream.findFirst({ where: { id: input.streamId, tenantId }, select: { id: true } }),
      prisma.period.findFirst({ where: { id: input.periodId, tenantId }, select: { id: true, name: true, type: true } }),
      prisma.subject.findFirst({ where: { id: input.subjectId, tenantId }, select: { id: true } }),
      staffId ? prisma.staff.findFirst({ where: { id: staffId, tenantId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true } }) : Promise.resolve(null),
    ]);
    if (!term) return { success: false, error: "Select a valid term." };
    if (!stream) return { success: false, error: "Select a valid class stream." };
    if (!period) return { success: false, error: "Select a valid period." };
    if (period.type !== "LESSON") return { success: false, error: `${period.name} is not a teaching period.` };
    if (!subject) return { success: false, error: "Choose a subject." };
    if (staffId && !staff) return { success: false, error: "Choose an active teacher." };

    const sameTime = { tenantId, academicTermId: term.id, dayOfWeek: day, periodId: period.id, streamId: { not: stream.id } };
    if (staff) {
      const clash = await prisma.timetableSlot.findFirst({
        where: { ...sameTime, staffId: staff.id },
        select: { stream: { select: { name: true, class: { select: { name: true } } } } },
      });
      if (clash) {
        return { success: false, error: `${staff.firstName} ${staff.lastName} already teaches ${clash.stream.class.name} ${clash.stream.name} at that time.` };
      }
    }
    if (room) {
      const clash = await prisma.timetableSlot.findFirst({
        where: { ...sameTime, room: { equals: room, mode: "insensitive" } },
        select: { stream: { select: { name: true, class: { select: { name: true } } } } },
      });
      if (clash) return { success: false, error: `${room} is already booked by ${clash.stream.class.name} ${clash.stream.name} at that time.` };
    }

    const data = { subjectId: subject.id, staffId: staff?.id || null, room };
    const existing = await prisma.timetableSlot.findFirst({
      where: { tenantId, academicTermId: term.id, streamId: stream.id, dayOfWeek: day, periodId: period.id },
      select: { id: true },
    });
    const saved = existing
      ? await prisma.timetableSlot.update({ where: { id: existing.id }, data })
      : await prisma.timetableSlot.create({
          data: { tenantId, academicTermId: term.id, streamId: stream.id, dayOfWeek: day, periodId: period.id, ...data },
        });
    revalidateScheduling();
    return { success: true, id: saved.id };
  } catch (error) {
    console.error("saveTimetableSlot error:", error);
    return { success: false, error: "Failed to save the lesson." };
  }
}

export async function clearTimetableSlot(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.timetableSlot.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Lesson not found." };
    revalidateScheduling();
    return { success: true };
  } catch (error) {
    console.error("clearTimetableSlot error:", error);
    return { success: false, error: "Failed to clear the lesson." };
  }
}

/** Copies one stream's lessons in a term into another stream (replacing its lessons). Teachers are not copied, to avoid clashes. */
export async function copyStreamTimetable(academicTermId: string, fromStreamId: string, toStreamId: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    if (fromStreamId === toStreamId) return { success: false, error: "Choose a different stream to copy to." };
    const [term, from, to] = await Promise.all([
      prisma.academicTerm.findFirst({ where: { id: academicTermId, tenantId }, select: { id: true } }),
      prisma.stream.findFirst({ where: { id: fromStreamId, tenantId }, select: { id: true } }),
      prisma.stream.findFirst({ where: { id: toStreamId, tenantId }, select: { id: true } }),
    ]);
    if (!term || !from || !to) return { success: false, error: "Select a valid term and streams." };
    const source = await prisma.timetableSlot.findMany({
      where: { tenantId, academicTermId: term.id, streamId: from.id },
      select: { dayOfWeek: true, periodId: true, subjectId: true },
    });
    if (source.length === 0) return { success: false, error: "The source stream has no lessons to copy." };
    await prisma.$transaction(
      async (tx) => {
        await tx.timetableSlot.deleteMany({ where: { tenantId, academicTermId: term.id, streamId: to.id } });
        await tx.timetableSlot.createMany({
          data: source.map((s) => ({ tenantId, academicTermId: term.id, streamId: to.id, ...s, staffId: null, room: null })),
        });
      },
      { maxWait: 15000, timeout: 30000 }
    );
    revalidateScheduling();
    return { success: true, count: source.length };
  } catch (error) {
    console.error("copyStreamTimetable error:", error);
    return { success: false, error: "Failed to copy the timetable." };
  }
}

// ─── Events ─────────────────────────────────────────────────────────────────

export async function getEvents() {
  const tenantId = await requireTenantId();
  return prisma.schoolEvent.findMany({ where: { tenantId }, orderBy: [{ date: "asc" }, { startTime: "asc" }] });
}

type EventInput = {
  title: string;
  type: string;
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  location?: string | null;
  audience?: string | null;
  description?: string | null;
  status?: string;
};

function cleanEvent(input: EventInput) {
  const title = String(input.title || "").trim();
  if (!title) return { error: "Event title is required." };
  if (title.length > 120) return { error: "Keep the title under 120 characters." };
  if (!DATE_RE.test(input.date || "")) return { error: "Choose the event date." };
  const startTime = input.startTime || null;
  const endTime = input.endTime || null;
  if (startTime && !TIME_RE.test(startTime)) return { error: "Enter the start time as HH:MM." };
  if (endTime && !TIME_RE.test(endTime)) return { error: "Enter the end time as HH:MM." };
  if (endTime && !startTime) return { error: "Add a start time before the end time." };
  if (startTime && endTime && toMin(endTime) <= toMin(startTime)) return { error: "The end time must be after the start time." };
  return {
    data: {
      title,
      type: EVENT_TYPES.includes(input.type) ? input.type : "Other",
      date: new Date(`${input.date}T00:00:00`),
      startTime,
      endTime,
      location: String(input.location || "").trim().slice(0, 120) || null,
      audience: String(input.audience || "").trim().slice(0, 120) || "Whole School",
      description: String(input.description || "").trim().slice(0, 2000) || null,
      status: EVENT_STATUSES.includes(input.status || "") ? input.status! : "SCHEDULED",
    },
  };
}

export async function createEvent(input: EventInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const v = cleanEvent(input);
    if ("error" in v) return { success: false, error: v.error };
    const session = await getSession();
    const ev = await prisma.schoolEvent.create({ data: { tenantId, ...v.data!, createdById: session?.userId || null } });
    revalidateScheduling();
    return { success: true, id: ev.id };
  } catch (error) {
    console.error("createEvent error:", error);
    return { success: false, error: "Failed to create the event." };
  }
}

export async function updateEvent(id: string, input: EventInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const v = cleanEvent(input);
    if ("error" in v) return { success: false, error: v.error };
    const res = await prisma.schoolEvent.updateMany({ where: { id, tenantId }, data: v.data! });
    if (res.count === 0) return { success: false, error: "Event not found." };
    revalidateScheduling();
    return { success: true };
  } catch (error) {
    console.error("updateEvent error:", error);
    return { success: false, error: "Failed to update the event." };
  }
}

export async function deleteEvent(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.schoolEvent.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Event not found." };
    revalidateScheduling();
    return { success: true };
  } catch (error) {
    console.error("deleteEvent error:", error);
    return { success: false, error: "Failed to delete the event." };
  }
}

// ─── Overview & header stats ────────────────────────────────────────────────

/** Teacher double-bookings in a term (should stay 0, since saving blocks them). */
async function countConflicts(tenantId: string, termId: string | null) {
  if (!termId) return 0;
  const groups = await prisma.timetableSlot.groupBy({
    by: ["dayOfWeek", "periodId", "staffId"],
    where: { tenantId, academicTermId: termId, staffId: { not: null } },
    _count: { _all: true },
  });
  return groups.filter((g) => g._count._all > 1).length;
}

export async function getSchedulingStats() {
  const tenantId = await requireTenantId();
  const termId = await resolveTermId(tenantId, null);
  const { iso } = await schoolToday(tenantId);
  const today = new Date(`${iso}T00:00:00`);
  const in30 = new Date(today.getTime() + 30 * 86400000);
  const [streams, upcomingEvents, dailyPeriods, conflicts] = await Promise.all([
    termId ? prisma.timetableSlot.groupBy({ by: ["streamId"], where: { tenantId, academicTermId: termId } }) : Promise.resolve([]),
    prisma.schoolEvent.count({ where: { tenantId, status: "SCHEDULED", date: { gte: today, lte: in30 } } }),
    prisma.period.count({ where: { tenantId, type: "LESSON" } }),
    countConflicts(tenantId, termId),
  ]);
  return { activeTimetables: streams.length, upcomingEvents, dailyPeriods, conflicts };
}

export async function getSchedulingOverview() {
  try {
    const tenantId = await requireTenantId();
    const termId = await resolveTermId(tenantId, null);
    const { iso, weekday } = await schoolToday(tenantId);
    const today = new Date(`${iso}T00:00:00`);
    const in30 = new Date(today.getTime() + 30 * 86400000);

    const [term, byStream, activeEvents, upcomingEventsList, weekly] = await Promise.all([
      termId ? prisma.academicTerm.findUnique({ where: { id: termId }, select: { name: true, isActiveTerm: true } }) : Promise.resolve(null),
      termId
        ? prisma.timetableSlot.groupBy({ by: ["streamId"], where: { tenantId, academicTermId: termId }, _count: { _all: true }, _max: { updatedAt: true } })
        : Promise.resolve([] as any[]),
      prisma.schoolEvent.count({ where: { tenantId, status: "SCHEDULED", date: { gte: today, lte: in30 } } }),
      prisma.schoolEvent.findMany({
        where: { tenantId, status: "SCHEDULED", date: { gte: today } },
        orderBy: { date: "asc" },
        take: 5,
        select: { id: true, title: true, date: true, type: true },
      }),
      termId
        ? prisma.timetableSlot.groupBy({ by: ["dayOfWeek"], where: { tenantId, academicTermId: termId }, _count: { _all: true } })
        : Promise.resolve([] as any[]),
    ]);

    // Lessons over the next 7 days = the weekly count for each upcoming weekday.
    const perDay = new Map<number, number>(weekly.map((w: any) => [w.dayOfWeek, w._count._all]));
    let upcomingClasses = 0;
    for (let i = 0; i < 7; i++) upcomingClasses += perDay.get(((weekday - 1 + i) % 7) + 1) || 0;

    const streamNames = await prisma.stream.findMany({
      where: { tenantId, id: { in: byStream.map((s: any) => s.streamId) } },
      select: { id: true, name: true, class: { select: { name: true } } },
    });
    const nameOf = new Map(streamNames.map((s) => [s.id, `${s.class.name} ${s.name}`]));
    const recentTimetables = [...byStream]
      .sort((a: any, b: any) => +new Date(b._max.updatedAt) - +new Date(a._max.updatedAt))
      .slice(0, 5)
      .map((s: any) => ({
        id: s.streamId,
        name: `${nameOf.get(s.streamId) || "Stream"} · ${term?.name || ""} (${s._count._all} lessons)`,
        status: term?.isActiveTerm ? "Active" : "Draft",
        createdAt: new Date(s._max.updatedAt).toISOString(),
      }));

    return {
      totalTimetables: byStream.length,
      activeEvents,
      upcomingClasses,
      recentTimetables,
      upcomingEventsList: upcomingEventsList.map((e) => ({ ...e, date: e.date.toISOString() })),
    };
  } catch (error) {
    console.error("Failed to fetch scheduling overview:", error);
    return { totalTimetables: 0, activeEvents: 0, upcomingClasses: 0, recentTimetables: [], upcomingEventsList: [] };
  }
}
