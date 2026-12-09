"use server";

import prisma from "@/lib/prisma";
import { AttendanceStatus, type Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";
import { getFeeStatusForStudents, resolveTerm, type StudentFeeStatus } from "@/lib/feeStatus";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

// Morning roll call: one register per stream per school day, with each student's fee
// position shown next to their name so the class teacher can follow up.

const STATUSES: AttendanceStatus[] = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];

/** Today's date in Kenya (YYYY-MM-DD), whatever the server's time zone. */
function todayInKenya() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());
}
const isIsoDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
// Dates are stored as local midnight, matching the rest of the app.
const toDate = (iso: string) => new Date(`${iso}T00:00:00`);
const isWeekend = (iso: string) => [0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());

async function currentStaff(tenantId: string) {
  const session = await getSession();
  if (!session?.userId) return null;
  return prisma.staff.findFirst({ where: { tenantId, userId: session.userId }, select: { id: true, firstName: true, lastName: true } });
}

async function activeYear(tenantId: string) {
  return (
    (await prisma.academicYear.findFirst({ where: { tenantId, isActiveYear: true } })) ||
    (await prisma.academicYear.findFirst({ where: { tenantId }, orderBy: { startDate: "desc" } }))
  );
}

export type RollCallStudent = {
  id: string;
  admissionNumber: string;
  name: string;
  status: AttendanceStatus;
  remarks: string;
  fees: StudentFeeStatus;
};

export async function getRollCall(dateStr?: string, streamId?: string) {
  try {
    const tenantId = await requireTenantId();
    const date = isIsoDate(dateStr) ? dateStr! : todayInKenya();
    const me = await currentStaff(tenantId);

    const streams = await prisma.stream.findMany({
      where: { tenantId },
      select: {
        id: true, name: true, classTeacherId: true,
        class: { select: { name: true } },
        classTeacher: { select: { firstName: true, lastName: true } },
      },
      orderBy: [{ class: { name: "asc" } }, { name: "asc" }],
    });
    if (!streams.length) return { success: false, error: "Add classes and streams in Registration → School Structure first." };

    const mine = me ? streams.filter(s => s.classTeacherId === me.id) : [];
    const stream =
      streams.find(s => s.id === streamId) ||
      mine[0] ||
      streams[0];

    const [term, year] = await Promise.all([resolveTerm(tenantId, toDate(date)), activeYear(tenantId)]);

    const [enrollments, register] = await Promise.all([
      prisma.studentEnrollment.findMany({
        where: { tenantId, streamId: stream.id, ...(year ? { academicYearId: year.id } : {}), student: { status: "ACTIVE" } },
        select: { student: { select: { id: true, admissionNumber: true, firstName: true, lastName: true } } },
        orderBy: [{ student: { firstName: "asc" } }, { student: { lastName: "asc" } }],
      }),
      prisma.attendanceRegister.findUnique({
        where: { streamId_date: { streamId: stream.id, date: toDate(date) } },
        select: {
          id: true,
          recordedBy: { select: { firstName: true, lastName: true } },
          records: { select: { studentId: true, status: true, remarks: true } },
        },
      }),
    ]);

    const ids = enrollments.map(e => e.student.id);
    const fees = await getFeeStatusForStudents(tenantId, ids, term?.id || null);
    const recordFor = new Map(register?.records.map(r => [r.studentId, r]) || []);

    const students: RollCallStudent[] = enrollments.map(({ student: s }) => {
      const r = recordFor.get(s.id);
      return {
        id: s.id,
        admissionNumber: s.admissionNumber,
        name: `${s.firstName} ${s.lastName}`.trim(),
        status: r?.status || "PRESENT",
        remarks: r?.remarks || "",
        fees: fees.get(s.id)!,
      };
    });

    return {
      success: true,
      data: {
        date,
        today: todayInKenya(),
        isWeekend: isWeekend(date),
        streams: streams.map(s => ({
          id: s.id,
          label: `${s.class.name} ${s.name}`.trim(),
          mine: !!me && s.classTeacherId === me.id,
        })),
        streamId: stream.id,
        streamLabel: `${stream.class.name} ${stream.name}`.trim(),
        classTeacher: stream.classTeacher ? `${stream.classTeacher.firstName} ${stream.classTeacher.lastName}` : "",
        termName: term?.name || "",
        hasTerm: !!term,
        taken: !!register,
        takenBy: register ? `${register.recordedBy.firstName} ${register.recordedBy.lastName}` : "",
        students,
      },
    };
  } catch (error) {
    console.error("getRollCall error:", error);
    return { success: false, error: "Failed to load the roll call." };
  }
}

export async function saveRollCall(data: {
  streamId: string;
  date: string;
  records: { studentId: string; status: AttendanceStatus; remarks?: string }[];
}) {
  try {
    const actor = await getActor();
    const tenantId = actor.tenantId;
    if (!isIsoDate(data.date)) return { success: false, error: "Pick a valid date." };
    if (data.date > todayInKenya()) return { success: false, error: "You can't take a roll call for a future date." };
    if (!Array.isArray(data.records) || !data.records.length) return { success: false, error: "There are no students in this stream." };
    if (data.records.some(r => !STATUSES.includes(r.status))) return { success: false, error: "Every student needs a valid status." };
    if (new Set(data.records.map(r => r.studentId)).size !== data.records.length) return { success: false, error: "A student appears twice. Reload and try again." };

    const stream = await prisma.stream.findFirst({ where: { id: data.streamId, tenantId }, select: { id: true, name: true, class: { select: { name: true } } } });
    if (!stream) return { success: false, error: "Stream not found." };

    const date = toDate(data.date);
    const term = await resolveTerm(tenantId, date);
    if (!term) return { success: false, error: "Set up an academic term in Settings → Academic before taking roll calls." };

    const me = await currentStaff(tenantId);
    const recorder = me || (await prisma.staff.findFirst({ where: { tenantId, status: "ACTIVE" }, orderBy: { hireDate: "asc" }, select: { id: true } }));
    if (!recorder) return { success: false, error: "Add at least one staff member before taking roll calls." };

    // Only students enrolled in this stream can be marked.
    const ids = data.records.map(r => r.studentId);
    const enrolled = await prisma.studentEnrollment.findMany({
      where: { tenantId, streamId: stream.id, studentId: { in: ids } },
      select: { studentId: true },
    });
    const allowed = new Set(enrolled.map(e => e.studentId));
    const records = data.records.filter(r => allowed.has(r.studentId));
    if (records.length !== data.records.length) return { success: false, error: "Some students are not in this stream. Reload and try again." };

    // One register per stream per day (@@unique streamId+date): re-saving updates it in place,
    // keeping each record's original createdById.
    const result = await prisma.$transaction(async tx => {
      const existing = await tx.attendanceRegister.findUnique({
        where: { streamId_date: { streamId: stream.id, date } },
        select: { id: true, tenantId: true, records: { select: { id: true, studentId: true, status: true, remarks: true } } },
      });
      if (existing && existing.tenantId !== tenantId) throw new Error("register belongs to another school");
      const register = existing
        ? await tx.attendanceRegister.update({ where: { id: existing.id }, data: { ...stampUpdate(actor) }, select: { id: true } })
        : await tx.attendanceRegister.create({
            data: { tenantId, academicTermId: term.id, streamId: stream.id, date, recordedById: recorder.id, ...stampCreate(actor) },
            select: { id: true },
          });

      const before = new Map((existing?.records || []).map(r => [r.studentId, r]));
      const fresh: Prisma.AttendanceRecordCreateManyInput[] = [];
      let changed = 0;
      for (const r of records) {
        const remarks = String(r.remarks || "").trim().slice(0, 300) || null;
        const old = before.get(r.studentId);
        before.delete(r.studentId);
        if (!old) {
          fresh.push({ registerId: register.id, studentId: r.studentId, status: r.status, remarks, ...stampCreate(actor) });
        } else if (old.status !== r.status || (old.remarks || null) !== remarks) {
          await tx.attendanceRecord.update({ where: { id: old.id }, data: { status: r.status, remarks, ...stampUpdate(actor) } });
          changed++;
        }
      }
      if (fresh.length) await tx.attendanceRecord.createMany({ data: fresh });
      // Students no longer on this stream's list drop off the register.
      const removed = [...before.values()].map(r => r.id);
      if (removed.length) await tx.attendanceRecord.deleteMany({ where: { registerId: register.id, id: { in: removed } } });
      return { id: register.id, created: !existing, changed: changed + fresh.length, removed: removed.length };
    }, { maxWait: 15000, timeout: 30000 });

    const count = (s: AttendanceStatus) => records.filter(r => r.status === s).length;
    const absent = count("ABSENT");
    await audit(actor, result.created ? "CREATE" : "UPDATE", "AttendanceRegister", result.id, {
      stream: `${stream.class.name} ${stream.name}`.trim(), date: data.date,
      present: count("PRESENT"), late: count("LATE"), absent, excused: count("EXCUSED"),
      changedRecords: result.changed, removedRecords: result.removed,
    });

    revalidatePath("/dashboard/student-life/attendance", "layout");
    const excused = count("EXCUSED");
    return { success: true, message: `Roll call ${result.created ? "saved" : "updated"}: ${records.length - absent - excused} in school, ${absent} absent${excused ? `, ${excused} excused` : ""}.` };
  } catch (error) {
    console.error("saveRollCall error:", error);
    return { success: false, error: "Failed to save the roll call." };
  }
}

/**
 * Academic results per student: mean exam score in the latest term that has results
 * for the student's class (the current term often has none until exams are marked).
 */
async function academicsFor(tenantId: string, byStream: Map<string, string[]>) {
  const ids = [...byStream.values()].flat();
  const results = ids.length
    ? await prisma.examResult.findMany({
        where: { tenantId, studentId: { in: ids }, numericScore: { not: null } },
        select: { studentId: true, numericScore: true, exam: { select: { academicTerm: { select: { id: true, name: true, startDate: true } } } } },
      })
    : [];
  const student = new Map<string, { mean: number | null; rank: number | null }>();
  const stream = new Map<string, { mean: number | null; termName: string }>();
  for (const [streamId, sIds] of byStream) {
    const set = new Set(sIds);
    const rs = results.filter(r => set.has(r.studentId));
    const latest = rs.reduce<null | { id: string; name: string; startDate: Date }>(
      (best, r) => (!best || r.exam.academicTerm.startDate > best.startDate ? r.exam.academicTerm : best), null);
    const sums = new Map<string, { t: number; n: number }>();
    for (const r of rs) {
      if (!latest || r.exam.academicTerm.id !== latest.id) continue;
      const a = sums.get(r.studentId) || { t: 0, n: 0 };
      a.t += r.numericScore!; a.n++;
      sums.set(r.studentId, a);
    }
    const means = [...sums].map(([id, a]) => ({ id, mean: Math.round((a.t / a.n) * 10) / 10 })).sort((a, b) => b.mean - a.mean);
    means.forEach((m, i) => student.set(m.id, { mean: m.mean, rank: means.findIndex(x => x.mean === m.mean) + 1 }));
    sIds.forEach(id => { if (!student.has(id)) student.set(id, { mean: null, rank: null }); });
    stream.set(streamId, {
      mean: means.length ? Math.round((means.reduce((t, m) => t + m.mean, 0) / means.length) * 10) / 10 : null,
      termName: latest?.name || "",
    });
  }
  return { student, stream };
}

/** Share of roll calls this term where the student was in school (present or late). */
async function attendanceFor(tenantId: string, termId: string | null, ids: string[]) {
  const out = new Map<string, { inSchool: number; total: number }>();
  if (!termId || !ids.length) return out;
  const records = await prisma.attendanceRecord.findMany({
    where: { studentId: { in: ids }, register: { tenantId, academicTermId: termId } },
    select: { studentId: true, status: true },
  });
  for (const r of records) {
    const a = out.get(r.studentId) || { inSchool: 0, total: 0 };
    a.total++;
    if (r.status === "PRESENT" || r.status === "LATE") a.inSchool++;
    out.set(r.studentId, a);
  }
  return out;
}
const pctOf = (a?: { inSchool: number; total: number }) => (a && a.total ? Math.round((a.inSchool / a.total) * 100) : null);

/** Academic and fee performance for every stream, plus a per-student list for one stream. */
export async function getClassBalances(streamId?: string) {
  try {
    const tenantId = await requireTenantId();
    const [term, year, me] = await Promise.all([resolveTerm(tenantId), activeYear(tenantId), currentStaff(tenantId)]);

    const enrollments = await prisma.studentEnrollment.findMany({
      where: { tenantId, ...(year ? { academicYearId: year.id } : {}), student: { status: "ACTIVE" } },
      select: {
        streamId: true,
        stream: { select: { name: true, classTeacherId: true, class: { select: { name: true } }, classTeacher: { select: { firstName: true, lastName: true } } } },
        student: { select: { id: true, admissionNumber: true, firstName: true, lastName: true } },
      },
    });
    const allIds = enrollments.map(e => e.student.id);
    const byStream = new Map<string, string[]>();
    enrollments.forEach(e => byStream.set(e.streamId, [...(byStream.get(e.streamId) || []), e.student.id]));
    const [fees, academics, attendance] = await Promise.all([
      getFeeStatusForStudents(tenantId, allIds, term?.id || null),
      academicsFor(tenantId, byStream),
      attendanceFor(tenantId, term?.id || null, allIds),
    ]);

    type Row = { streamId: string; label: string; classTeacher: string; mine: boolean; students: number; billed: number; paid: number; balance: number; cleared: number; owing: number; byType: Record<string, number>; meanScore: number | null; resultsTerm: string; attendancePct: number | null; att: { inSchool: number; total: number } };
    const rows = new Map<string, Row>();
    for (const e of enrollments) {
      const f = fees.get(e.student.id)!;
      const r = rows.get(e.streamId) || {
        streamId: e.streamId,
        label: `${e.stream.class.name} ${e.stream.name}`.trim(),
        classTeacher: e.stream.classTeacher ? `${e.stream.classTeacher.firstName} ${e.stream.classTeacher.lastName}` : "",
        mine: !!me && e.stream.classTeacherId === me.id,
        students: 0, billed: 0, paid: 0, balance: 0, cleared: 0, owing: 0, byType: {},
        meanScore: academics.stream.get(e.streamId)?.mean ?? null,
        resultsTerm: academics.stream.get(e.streamId)?.termName || "",
        attendancePct: null, att: { inSchool: 0, total: 0 },
      };
      const a = attendance.get(e.student.id);
      if (a) { r.att.inSchool += a.inSchool; r.att.total += a.total; }
      r.students++;
      r.billed += f.billed;
      r.paid += f.paid;
      r.balance += f.balance;
      if (f.status === "CLEARED") r.cleared++;
      if (f.balance > 0.5) r.owing++;
      for (const l of f.lines) if (l.balance > 0) r.byType[l.type] = (r.byType[l.type] || 0) + l.balance;
      rows.set(e.streamId, r);
    }
    rows.forEach(r => { r.attendancePct = pctOf(r.att); });
    const classes = [...rows.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

    const selected = classes.find(c => c.streamId === streamId) || classes.find(c => c.mine) || classes[0] || null;
    const students = selected
      ? enrollments
          .filter(e => e.streamId === selected.streamId)
          .map(e => ({
            id: e.student.id,
            admissionNumber: e.student.admissionNumber,
            name: `${e.student.firstName} ${e.student.lastName}`.trim(),
            fees: fees.get(e.student.id)!,
            meanScore: academics.student.get(e.student.id)?.mean ?? null,
            rank: academics.student.get(e.student.id)?.rank ?? null,
            attendancePct: pctOf(attendance.get(e.student.id)),
          }))
          .sort((a, b) => b.fees.balance - a.fees.balance)
      : [];

    return { success: true, data: { termName: term?.name || "", classes, selectedId: selected?.streamId || "", students } };
  } catch (error) {
    console.error("getClassBalances error:", error);
    return { success: false, error: "Failed to load class balances." };
  }
}
