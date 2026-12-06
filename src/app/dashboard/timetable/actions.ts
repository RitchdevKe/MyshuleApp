"use server";

import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const COLOR_PALETTES = [
  { icon: "📉", bg: "bg-blue-50",    border: "border-blue-200",    text: "text-blue-800",    ringColor: "ring-blue-400" },
  { icon: "📝", bg: "bg-emerald-50", border: "border-emerald-200", text: "text-emerald-800", ringColor: "ring-emerald-400" },
  { icon: "🔬", bg: "bg-violet-50",  border: "border-violet-200",  text: "text-violet-800",  ringColor: "ring-violet-400" },
  { icon: "🏺", bg: "bg-amber-50",   border: "border-amber-200",   text: "text-amber-800",   ringColor: "ring-amber-400" },
  { icon: "🌍", bg: "bg-sky-50",     border: "border-sky-200",     text: "text-sky-800",     ringColor: "ring-sky-400" },
  { icon: "🎨", bg: "bg-pink-50",    border: "border-pink-200",    text: "text-pink-800",    ringColor: "ring-pink-400" },
  { icon: "🕊️", bg: "bg-orange-50",  border: "border-orange-200",  text: "text-orange-800",  ringColor: "ring-orange-400" },
  { icon: "💬", bg: "bg-teal-50",    border: "border-teal-200",    text: "text-teal-800",    ringColor: "ring-teal-400" },
  { icon: "⚡", bg: "bg-indigo-50",  border: "border-indigo-200",  text: "text-indigo-800",  ringColor: "ring-indigo-400" },
  { icon: "🧪", bg: "bg-lime-50",    border: "border-lime-200",    text: "text-lime-800",    ringColor: "ring-lime-400" },
];

export async function getTimetableData() {
  const session = await getSession();
  if (!session?.tenantId) {
    throw new Error("Unauthorized");
  }
  const tenantId = session.tenantId;

  const activeTerm = await prisma.academicTerm.findFirst({
    where: { tenantId, isActiveTerm: true },
    select: { id: true, name: true, startDate: true, endDate: true },
  });

  const [dbSubjects, dbStaff, dbStreams, dbPeriods, slots, plans] = await Promise.all([
    prisma.subject.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.staff.findMany({
      where: { tenantId, status: "ACTIVE" },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true },
    }),
    prisma.stream.findMany({
      where: { tenantId },
      orderBy: [{ class: { name: "asc" } }, { name: "asc" }],
      select: { id: true, name: true, classId: true, class: { select: { name: true } } },
    }),
    prisma.period.findMany({ where: { tenantId }, orderBy: { startTime: "asc" } }),
    activeTerm
      ? prisma.timetableSlot.findMany({
          where: { tenantId, academicTermId: activeTerm.id },
          select: { streamId: true, dayOfWeek: true, periodId: true, subjectId: true, staffId: true, room: true },
        })
      : Promise.resolve([]),
    // Latest lesson-plan topic per subject and class, shown on each lesson.
    prisma.lessonPlan.findMany({
      where: { tenantId, status: { in: ["APPROVED", "PENDING_REVIEW"] } },
      orderBy: { updatedAt: "desc" },
      select: { subjectId: true, classId: true, topic: true },
    }),
  ]);

  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const PERIODS = dbPeriods.map((p) => ({
    id: p.id,
    label: p.name,
    time: `${p.startTime} – ${p.endTime}`,
    startMin: toMin(p.startTime),
    endMin: toMin(p.endTime),
    isBreak: p.type === "BREAK" || p.type === "LUNCH",
    isActivity: p.type === "ASSEMBLY" || p.type === "OTHER",
  }));
  const lessonPeriods = dbPeriods.filter((p) => p.type === "LESSON");

  const subjectIndex = new Map(dbSubjects.map((s, i) => [s.id, i]));
  const SUBJECTS = dbSubjects.map((s, i) => ({ name: s.name, ...COLOR_PALETTES[i % COLOR_PALETTES.length] }));

  // A teacher's main subject = the one they teach most this term.
  const mainSubject = new Map<string, string>();
  const tally = new Map<string, Map<string, number>>();
  for (const s of slots) {
    if (!s.staffId) continue;
    const m = tally.get(s.staffId) || new Map<string, number>();
    m.set(s.subjectId, (m.get(s.subjectId) || 0) + 1);
    tally.set(s.staffId, m);
  }
  for (const [staffId, m] of tally) {
    const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) mainSubject.set(staffId, dbSubjects[subjectIndex.get(top[0]) ?? 0]?.name || "");
  }
  const TEACHERS = dbStaff.map((s) => ({
    id: s.id,
    name: `${s.firstName[0]}. ${s.lastName}`,
    short: s.lastName,
    subject: mainSubject.get(s.id) || "",
  }));
  const teacherById = new Map(TEACHERS.map((t) => [t.id, t]));
  const NO_TEACHER = { id: "none", name: "No teacher assigned", short: "No teacher", subject: "" };

  const CLASSES = dbStreams.map((s) => `${s.class.name} ${s.name}`);
  const ROOMS = [...new Set(slots.map((s) => s.room).filter(Boolean))] as string[];

  const topicOf = new Map<string, string>();
  for (const p of plans) {
    const key = `${p.subjectId}|${p.classId}`;
    if (!topicOf.has(key)) topicOf.set(key, p.topic);
  }

  // SCHEDULE[stream][day 0-4][lesson period index] = lesson or null.
  const slotMap = new Map(slots.map((s) => [`${s.streamId}|${s.dayOfWeek}|${s.periodId}`, s]));
  const SCHEDULE = dbStreams.map((st) =>
    [1, 2, 3, 4, 5].map((day) =>
      lessonPeriods.map((p) => {
        const s = slotMap.get(`${st.id}|${day}|${p.id}`);
        if (!s) return null;
        const si = subjectIndex.get(s.subjectId);
        if (si === undefined) return null;
        return {
          subject: SUBJECTS[si],
          teacher: (s.staffId && teacherById.get(s.staffId)) || NO_TEACHER,
          room: s.room || "",
          topic: topicOf.get(`${s.subjectId}|${st.classId}`) || "",
        };
      })
    )
  );

  // School calendar context so "live" status follows the school's own clock,
  // working days and term dates (no live lessons on weekends or holidays).
  const [tenant, settings] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }),
    prisma.academicSettings.findUnique({
      where: { tenantId },
      select: {
        enableRemedialClasses: true,
        remedialWeekends: true,
        remedialHolidays: true,
        remedialStartTime: true,
        remedialEndTime: true,
      },
    }),
  ]);

  const timezone = tenant?.timezone || "Africa/Nairobi";
  // Term dates are stored as local midnight; render them as YYYY-MM-DD in the school's timezone.
  const localDate = (d: Date) => {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    } catch {
      return d.toISOString().slice(0, 10);
    }
  };

  const CALENDAR = {
    timezone,
    term: activeTerm
      ? { name: activeTerm.name, start: localDate(activeTerm.startDate), end: localDate(activeTerm.endDate) }
      : null,
    remedial: {
      enabled: !!settings?.enableRemedialClasses,
      weekends: !!settings?.remedialWeekends,
      holidays: !!settings?.remedialHolidays,
      start: settings?.remedialStartTime || null,
      end: settings?.remedialEndTime || null,
    },
  };

  return {
    SUBJECTS,
    TEACHERS,
    CLASSES,
    ROOMS,
    SCHEDULE,
    PERIODS,
    HAS_TERM: !!activeTerm,
    CALENDAR,
  };
}
