"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { resolveTerm } from "@/lib/feeStatus";
import type { AttendanceStatus, Prisma } from "@prisma/client";

// Read-side queries for Student Life > Attendance. All data comes from the morning roll call
// (AttendanceRegister / AttendanceRecord, one register per stream per day), scoped to the signed-in school.
// "In school" = PRESENT or LATE. EXCUSED counts as a recorded day but not as in school.

const CHRONIC_PCT = 80; // below this share of days in school (with enough days recorded) is a concern
const MIN_DAYS = 5; // days recorded before a percentage is judged
const LATE_LIMIT = 3; // late this many times in the term = repeated lateness
const STREAK = 3; // this many most recent roll calls absent = consecutive absence

function todayInKenya() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());
}
const isIsoDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
// Register dates are stored as local midnight (see daily/actions.ts).
const toDate = (iso: string) => new Date(`${iso}T00:00:00`);
const isoOf = (d: Date) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};
const pct = (inSchool: number, total: number) => (total ? Math.round((inSchool / total) * 1000) / 10 : null);
const inSchool = (s: AttendanceStatus) => s === "PRESENT" || s === "LATE";

type Tally = { PRESENT: number; ABSENT: number; LATE: number; EXCUSED: number; total: number };
const emptyTally = (): Tally => ({ PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: 0 });

/** Per-student status tallies for registers matching `registerWhere` (always scoped to the tenant). */
async function tallies(tenantId: string, registerWhere: Prisma.AttendanceRegisterWhereInput = {}) {
  const rows = await prisma.attendanceRecord.groupBy({
    by: ["studentId", "status"],
    where: { register: { tenantId, ...registerWhere } },
    _count: { _all: true },
  });
  const out = new Map<string, Tally>();
  for (const r of rows) {
    const t = out.get(r.studentId) || emptyTally();
    t[r.status] += r._count._all;
    t.total += r._count._all;
    out.set(r.studentId, t);
  }
  return out;
}

/** Students whose last STREAK recorded roll calls this term were all ABSENT. */
async function consecutiveAbsentees(tenantId: string, termId: string) {
  const recent = await prisma.attendanceRecord.findMany({
    where: { register: { tenantId, academicTermId: termId, date: { gte: new Date(Date.now() - 30 * 86400000) } } },
    select: { studentId: true, status: true, register: { select: { date: true } } },
    orderBy: { register: { date: "desc" } },
  });
  const seen = new Map<string, AttendanceStatus[]>();
  for (const r of recent) {
    const list = seen.get(r.studentId) || [];
    if (list.length < STREAK) list.push(r.status);
    seen.set(r.studentId, list);
  }
  return [...seen].filter(([, l]) => l.length === STREAK && l.every(s => s === "ABSENT")).map(([id]) => id);
}

async function studentLabels(tenantId: string, ids: string[]) {
  if (!ids.length) return new Map<string, { name: string; admissionNumber: string; className: string }>();
  const rows = await prisma.student.findMany({
    where: { tenantId, id: { in: ids } },
    select: {
      id: true, firstName: true, lastName: true, admissionNumber: true,
      enrollments: { select: { class: { select: { name: true } }, stream: { select: { name: true } }, academicYear: { select: { startDate: true } } } },
    },
  });
  return new Map(rows.map(s => {
    const e = [...s.enrollments].sort((a, b) => +b.academicYear.startDate - +a.academicYear.startDate)[0];
    return [s.id, { name: `${s.firstName} ${s.lastName}`.trim(), admissionNumber: s.admissionNumber, className: e ? `${e.class.name} ${e.stream.name}`.trim() : "" }];
  }));
}

/** Header cards on every attendance tab. */
export async function getAttendanceLayoutStats() {
  try {
    const tenantId = await requireTenantId();
    const term = await resolveTerm(tenantId);
    const today = toDate(todayInKenya());
    const [termT, todayRecords] = await Promise.all([
      term ? tallies(tenantId, { academicTermId: term.id }) : Promise.resolve(new Map<string, Tally>()),
      prisma.attendanceRecord.groupBy({ by: ["status"], where: { register: { tenantId, date: today } }, _count: { _all: true } }),
    ]);
    let ins = 0, tot = 0, perfect = 0;
    termT.forEach(t => {
      ins += t.PRESENT + t.LATE; tot += t.total;
      if (t.total > 0 && t.ABSENT === 0 && t.EXCUSED === 0) perfect++;
    });
    const todayOf = (s: AttendanceStatus) => todayRecords.find(r => r.status === s)?._count._all || 0;
    const avg = pct(ins, tot);
    return {
      termName: term?.name || "",
      averageAttendance: avg === null ? "—" : `${avg}%`,
      perfectAttendance: perfect,
      excusedToday: todayOf("EXCUSED"),
      absentToday: todayOf("ABSENT"),
    };
  } catch (error) {
    console.error("getAttendanceLayoutStats error:", error);
    return { termName: "", averageAttendance: "—", perfectAttendance: 0, excusedToday: 0, absentToday: 0 };
  }
}

export type AttendanceException = {
  key: string;
  type: "Chronic Absence" | "Consecutive Absence" | "Lateness";
  priority: "High" | "Medium" | "Low";
  studentId: string;
  title: string;
  details: string;
};

/** Overview tab: today's roll calls, attendance by class this term, and students needing follow-up. */
export async function getAttendanceOverview() {
  try {
    const tenantId = await requireTenantId();
    const term = await resolveTerm(tenantId);
    const todayIso = todayInKenya();
    const today = toDate(todayIso);

    const [todayRegs, streamCount] = await Promise.all([
      prisma.attendanceRegister.findMany({
        where: { tenantId, date: today },
        select: { streamId: true, records: { select: { status: true } } },
      }),
      prisma.stream.count({ where: { tenantId } }),
    ]);
    const t = emptyTally();
    todayRegs.forEach(r => r.records.forEach(x => { t[x.status]++; t.total++; }));

    let byClass: { className: string; pct: number | null; days: number }[] = [];
    const exceptions: AttendanceException[] = [];
    if (term) {
      const records = await prisma.attendanceRecord.findMany({
        where: { register: { tenantId, academicTermId: term.id } },
        select: { status: true, register: { select: { stream: { select: { class: { select: { name: true } } } } } } },
      });
      const cls = new Map<string, { i: number; n: number }>();
      records.forEach(r => {
        const k = r.register.stream.class.name;
        const a = cls.get(k) || { i: 0, n: 0 };
        a.n++; if (inSchool(r.status)) a.i++;
        cls.set(k, a);
      });
      byClass = [...cls].map(([className, a]) => ({ className, pct: pct(a.i, a.n), days: a.n }))
        .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }));

      const [termT, streak] = await Promise.all([tallies(tenantId, { academicTermId: term.id }), consecutiveAbsentees(tenantId, term.id)]);
      const chronic = [...termT].filter(([, x]) => x.total >= MIN_DAYS && (pct(x.PRESENT + x.LATE, x.total) ?? 100) < CHRONIC_PCT);
      const late = [...termT].filter(([, x]) => x.LATE >= LATE_LIMIT);
      const labels = await studentLabels(tenantId, [...new Set([...chronic.map(c => c[0]), ...late.map(c => c[0]), ...streak])]);
      const who = (id: string) => { const l = labels.get(id); return l ? `${l.name}${l.className ? ` (${l.className})` : ""}` : "Unknown student"; };
      streak.forEach(id => exceptions.push({
        key: `streak-${id}`, type: "Consecutive Absence", priority: "High", studentId: id,
        title: `${who(id)} absent the last ${STREAK} roll calls`,
        details: `Marked absent at each of the last ${STREAK} morning roll calls recorded for this student in ${term.name}. Contact the parent or guardian.`,
      }));
      chronic.forEach(([id, x]) => exceptions.push({
        key: `chronic-${id}`, type: "Chronic Absence", priority: "High", studentId: id,
        title: `${who(id)} at ${pct(x.PRESENT + x.LATE, x.total)}% attendance`,
        details: `In school ${x.PRESENT + x.LATE} of ${x.total} recorded days in ${term.name} (absent ${x.ABSENT}, excused ${x.EXCUSED}). Below the ${CHRONIC_PCT}% threshold.`,
      }));
      late.forEach(([id, x]) => exceptions.push({
        key: `late-${id}`, type: "Lateness", priority: x.LATE >= LATE_LIMIT * 2 ? "Medium" : "Low", studentId: id,
        title: `${who(id)} late ${x.LATE} times this term`,
        details: `Marked late ${x.LATE} times out of ${x.total} recorded days in ${term.name}.`,
      }));
    }

    return {
      success: true as const,
      data: {
        termName: term?.name || "",
        today: todayIso,
        streamsTaken: new Set(todayRegs.map(r => r.streamId)).size,
        streamCount,
        todayPct: pct(t.PRESENT + t.LATE, t.total),
        present: t.PRESENT, absent: t.ABSENT, late: t.LATE, excused: t.EXCUSED,
        byClass,
        exceptions,
      },
    };
  } catch (error) {
    console.error("getAttendanceOverview error:", error);
    return { success: false as const, error: "Failed to load the attendance overview." };
  }
}

/** Students tab: every active student with this term's attendance percentage. */
export async function getStudentAttendanceList() {
  try {
    const tenantId = await requireTenantId();
    const term = await resolveTerm(tenantId);
    const [students, termT] = await Promise.all([
      prisma.student.findMany({
        where: { tenantId, status: "ACTIVE" },
        select: {
          id: true, firstName: true, lastName: true, admissionNumber: true,
          enrollments: { select: { class: { select: { name: true } }, stream: { select: { name: true } }, academicYear: { select: { startDate: true } } } },
        },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      }),
      term ? tallies(tenantId, { academicTermId: term.id }) : Promise.resolve(new Map<string, Tally>()),
    ]);
    return {
      success: true as const,
      termName: term?.name || "",
      students: students.map(s => {
        const e = [...s.enrollments].sort((a, b) => +b.academicYear.startDate - +a.academicYear.startDate)[0];
        const x = termT.get(s.id);
        return {
          id: s.id,
          name: `${s.firstName} ${s.lastName}`.trim(),
          admissionNumber: s.admissionNumber,
          className: e ? `${e.class.name} ${e.stream.name}`.trim() : "",
          pct: x ? pct(x.PRESENT + x.LATE, x.total) : null,
          days: x?.total || 0,
        };
      }),
    };
  } catch (error) {
    console.error("getStudentAttendanceList error:", error);
    return { success: false as const, error: "Failed to load students.", termName: "", students: [] };
  }
}

/** One student's attendance history (latest first) with term and all-time totals. */
export async function getStudentAttendanceHistory(studentId: string) {
  try {
    const tenantId = await requireTenantId();
    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
      select: {
        id: true, firstName: true, lastName: true, admissionNumber: true,
        parents: { where: { tenantId }, select: { relationship: true, parent: { select: { id: true, firstName: true, lastName: true, phonePrimary: true } } } },
      },
    });
    if (!student) return { success: false as const, error: "Student not found." };
    const term = await resolveTerm(tenantId);
    const records = await prisma.attendanceRecord.findMany({
      where: { studentId, register: { tenantId } },
      select: {
        id: true, status: true, remarks: true,
        register: { select: { date: true, academicTermId: true, stream: { select: { name: true, class: { select: { name: true } } } }, recordedBy: { select: { firstName: true, lastName: true } } } },
      },
      orderBy: { register: { date: "desc" } },
      take: 400,
    });
    const all = emptyTally(), cur = emptyTally();
    records.forEach(r => {
      all[r.status]++; all.total++;
      if (term && r.register.academicTermId === term.id) { cur[r.status]++; cur.total++; }
    });
    return {
      success: true as const,
      data: {
        id: student.id,
        name: `${student.firstName} ${student.lastName}`.trim(),
        admissionNumber: student.admissionNumber,
        parents: student.parents.map(p => ({ id: p.parent.id, name: `${p.parent.firstName} ${p.parent.lastName}`.trim(), relationship: p.relationship, phone: p.parent.phonePrimary })),
        termName: term?.name || "",
        term: { ...cur, pct: pct(cur.PRESENT + cur.LATE, cur.total) },
        allTime: { ...all, pct: pct(all.PRESENT + all.LATE, all.total) },
        records: records.map(r => ({
          id: r.id,
          date: isoOf(r.register.date),
          status: r.status,
          remarks: r.remarks || "",
          stream: `${r.register.stream.class.name} ${r.register.stream.name}`.trim(),
          recordedBy: `${r.register.recordedBy.firstName} ${r.register.recordedBy.lastName}`.trim(),
        })),
      },
    };
  } catch (error) {
    console.error("getStudentAttendanceHistory error:", error);
    return { success: false as const, error: "Failed to load the student's attendance." };
  }
}

/** Leave tab: excused absences recorded in roll calls between two dates (defaults: last 30 days). */
export async function getExcusedAbsences(from?: string, to?: string) {
  try {
    const tenantId = await requireTenantId();
    const end = isIsoDate(to) ? to! : todayInKenya();
    const start = isIsoDate(from) ? from! : isoOf(new Date(toDate(end).getTime() - 30 * 86400000));
    if (start > end) return { success: false as const, error: "The start date must be on or before the end date." };
    const rows = await prisma.attendanceRecord.findMany({
      where: { status: "EXCUSED", register: { tenantId, date: { gte: toDate(start), lte: toDate(end) } } },
      select: {
        id: true, remarks: true, studentId: true,
        student: { select: { firstName: true, lastName: true, admissionNumber: true } },
        register: { select: { date: true, streamId: true, stream: { select: { name: true, class: { select: { name: true } } } }, recordedBy: { select: { firstName: true, lastName: true } } } },
      },
      orderBy: { register: { date: "desc" } },
      take: 1000,
    });
    return {
      success: true as const,
      from: start, to: end,
      rows: rows.map(r => ({
        id: r.id,
        studentId: r.studentId,
        date: isoOf(r.register.date),
        streamId: r.register.streamId,
        student: `${r.student.firstName} ${r.student.lastName}`.trim(),
        admissionNumber: r.student.admissionNumber,
        className: `${r.register.stream.class.name} ${r.register.stream.name}`.trim(),
        reason: r.remarks || "",
        recordedBy: `${r.register.recordedBy.firstName} ${r.register.recordedBy.lastName}`.trim(),
      })),
    };
  } catch (error) {
    console.error("getExcusedAbsences error:", error);
    return { success: false as const, error: "Failed to load excused absences." };
  }
}

/** Reports tab: the classes to filter by and the current term's dates as defaults. */
export async function getReportOptions() {
  try {
    const tenantId = await requireTenantId();
    const [classes, term] = await Promise.all([
      prisma.class.findMany({ where: { tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      resolveTerm(tenantId),
    ]);
    return {
      classes: classes.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
      termName: term?.name || "",
      termStart: term ? isoOf(term.startDate) : "",
      termEnd: term ? isoOf(term.endDate) : "",
      today: todayInKenya(),
    };
  } catch (error) {
    console.error("getReportOptions error:", error);
    return { classes: [], termName: "", termStart: "", termEnd: "", today: todayInKenya() };
  }
}

export type ReportType = "log" | "students" | "classes";

export async function generateAttendanceReport(params: { type: ReportType; classId?: string; startDate?: string; endDate?: string }) {
  try {
    const tenantId = await requireTenantId();
    if (params.startDate && !isIsoDate(params.startDate)) return { success: false as const, error: "Pick a valid start date." };
    if (params.endDate && !isIsoDate(params.endDate)) return { success: false as const, error: "Pick a valid end date." };
    if (params.startDate && params.endDate && params.startDate > params.endDate) return { success: false as const, error: "The start date must be on or before the end date." };
    if (params.classId && !(await prisma.class.findFirst({ where: { id: params.classId, tenantId }, select: { id: true } }))) {
      return { success: false as const, error: "Class not found." };
    }

    const date: Prisma.DateTimeFilter = {};
    if (params.startDate) date.gte = toDate(params.startDate);
    if (params.endDate) date.lte = toDate(params.endDate);
    const registerWhere: Prisma.AttendanceRegisterWhereInput = {
      tenantId,
      ...(params.startDate || params.endDate ? { date } : {}),
      ...(params.classId ? { stream: { classId: params.classId } } : {}),
    };

    const records = await prisma.attendanceRecord.findMany({
      where: { register: registerWhere },
      select: {
        id: true, status: true, remarks: true, studentId: true,
        student: { select: { firstName: true, lastName: true, admissionNumber: true } },
        register: { select: { date: true, streamId: true, stream: { select: { name: true, class: { select: { name: true } } } } } },
      },
      orderBy: [{ register: { date: "desc" } }, { student: { firstName: "asc" } }],
      take: 20000,
    });

    const per = new Map<string, Tally & { name: string; adm: string; cls: string }>();
    const perClass = new Map<string, Tally & { students: Set<string>; registers: Set<string> }>();
    const t = emptyTally();
    for (const r of records) {
      const cls = `${r.register.stream.class.name} ${r.register.stream.name}`.trim();
      t[r.status]++; t.total++;
      const s = per.get(r.studentId) || { ...emptyTally(), name: `${r.student.firstName} ${r.student.lastName}`.trim(), adm: r.student.admissionNumber, cls };
      s[r.status]++; s.total++;
      per.set(r.studentId, s);
      const c = perClass.get(cls) || { ...emptyTally(), students: new Set<string>(), registers: new Set<string>() };
      c[r.status]++; c.total++; c.students.add(r.studentId); c.registers.add(`${r.register.streamId}|${+r.register.date}`);
      perClass.set(cls, c);
    }
    const chronic = [...per.values()].filter(s => s.total >= MIN_DAYS && (pct(s.PRESENT + s.LATE, s.total) ?? 100) < CHRONIC_PCT).length;
    const avg = pct(t.PRESENT + t.LATE, t.total);
    const summary = {
      totalStudents: per.size,
      averageAttendance: avg === null ? "—" : `${avg}%`,
      totalAbsences: t.ABSENT,
      chronicAbsentees: chronic,
      records: t.total,
    };

    let columns: string[];
    let rows: (string | number)[][];
    if (params.type === "students") {
      columns = ["Adm No", "Student", "Class", "Days recorded", "Present", "Late", "Absent", "Excused", "Attendance %"];
      rows = [...per.values()]
        .map(s => ({ s, p: pct(s.PRESENT + s.LATE, s.total) ?? 0 }))
        .sort((a, b) => a.p - b.p || a.s.name.localeCompare(b.s.name))
        .map(({ s, p }) => [s.adm, s.name, s.cls, s.total, s.PRESENT, s.LATE, s.ABSENT, s.EXCUSED, p]);
    } else if (params.type === "classes") {
      columns = ["Class", "Roll calls", "Students", "Present", "Late", "Absent", "Excused", "Attendance %"];
      rows = [...perClass]
        .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
        .map(([cls, c]) => [cls, c.registers.size, c.students.size, c.PRESENT, c.LATE, c.ABSENT, c.EXCUSED, pct(c.PRESENT + c.LATE, c.total) ?? 0]);
    } else {
      columns = ["Date", "Adm No", "Student", "Class", "Status", "Remarks"];
      rows = records.map(r => [
        isoOf(r.register.date), r.student.admissionNumber, `${r.student.firstName} ${r.student.lastName}`.trim(),
        `${r.register.stream.class.name} ${r.register.stream.name}`.trim(), r.status, r.remarks || "",
      ]);
    }
    return { success: true as const, summary, columns, rows, truncated: records.length >= 20000 };
  } catch (error) {
    console.error("generateAttendanceReport error:", error);
    return { success: false as const, error: "Failed to generate the report." };
  }
}

/** Student Life landing page figures. */
export async function getStudentLifeSummary() {
  try {
    const tenantId = await requireTenantId();
    const term = await resolveTerm(tenantId);
    const now = new Date();
    const [termT, openCases, openWelfare, activities, members, leaders, events] = await Promise.all([
      term ? tallies(tenantId, { academicTermId: term.id }) : Promise.resolve(new Map<string, Tally>()),
      prisma.disciplinaryIncident.count({ where: { tenantId, status: "OPEN" } }),
      prisma.welfareSession.count({ where: { tenantId, status: "OPEN" } }),
      prisma.extracurricularActivity.count({ where: { tenantId } }),
      prisma.extracurricularMembership.count({ where: { activity: { tenantId } } }),
      prisma.leadershipPosition.count({ where: { tenantId, studentId: { not: null } } }),
      prisma.engagementEvent.findMany({ where: { tenantId, date: { gte: toDate(todayInKenya()) } }, orderBy: { date: "asc" }, take: 5, select: { id: true, name: true, date: true, location: true } }),
    ]);
    let ins = 0, tot = 0, chronic = 0, late = 0;
    termT.forEach(x => {
      ins += x.PRESENT + x.LATE; tot += x.total;
      if (x.total >= MIN_DAYS && (pct(x.PRESENT + x.LATE, x.total) ?? 100) < CHRONIC_PCT) chronic++;
      if (x.LATE >= LATE_LIMIT) late++;
    });
    return {
      termName: term?.name || "",
      attendancePct: pct(ins, tot),
      openCases, openWelfare, activities, members, leaders, chronic, late,
      events: events.map(e => ({ id: e.id, name: e.name, date: e.date.toISOString(), location: e.location })),
      now: now.toISOString(),
    };
  } catch (error) {
    console.error("getStudentLifeSummary error:", error);
    return null;
  }
}
