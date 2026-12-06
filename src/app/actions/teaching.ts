"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";

type Result = { success: boolean; error?: string; id?: string; count?: number };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PATHS = {
  plans: "/dashboard/academics/teaching/lesson-planning",
  assignments: "/dashboard/academics/teaching/assignments",
  records: "/dashboard/academics/teaching/records",
  workspace: "/dashboard/academics/teaching",
};
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** The signed-in user's staff record, if they have one. */
async function myStaff(tenantId: string) {
  const session = await getSession();
  if (!session?.userId) return null;
  return prisma.staff.findFirst({ where: { tenantId, userId: session.userId }, select: { id: true, firstName: true, lastName: true } });
}

async function activeStaffList(tenantId: string) {
  const staff = await prisma.staff.findMany({
    where: { tenantId, status: "ACTIVE" },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    select: { id: true, firstName: true, lastName: true },
  });
  return staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}` }));
}

// ─── Lesson plans ───────────────────────────────────────────────────────────

export async function getLessonPlanningData() {
  const tenantId = await requireTenantId();
  const [plans, subjects, classes, teachers, me] = await Promise.all([
    prisma.lessonPlan.findMany({
      where: { tenantId },
      orderBy: { updatedAt: "desc" },
      include: {
        subject: { select: { name: true } },
        class: { select: { name: true } },
        staff: { select: { firstName: true, lastName: true } },
      },
    }),
    prisma.subject.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }),
    prisma.class.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    activeStaffList(tenantId),
    myStaff(tenantId),
  ]);
  return {
    plans: plans.map((p) => ({
      id: p.id,
      subjectId: p.subjectId,
      classId: p.classId,
      staffId: p.staffId,
      subject: p.subject.name,
      className: p.class.name,
      teacher: `${p.staff.firstName} ${p.staff.lastName}`,
      week: p.week,
      topic: p.topic,
      objectives: p.objectives,
      activities: p.activities,
      resources: p.resources || "",
      status: p.status,
      reviewNotes: p.reviewNotes || "",
      updatedAt: p.updatedAt.toISOString(),
    })),
    subjects,
    classes,
    teachers,
    myStaffId: me?.id || null,
  };
}

type PlanInput = { subjectId: string; classId: string; staffId: string; week: string; topic: string; objectives: string; activities: string; resources?: string };

export async function saveLessonPlan(id: string | null, input: PlanInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const topic = text(input.topic, 200);
    const week = text(input.week, 40);
    const objectives = text(input.objectives, 4000);
    const activities = text(input.activities, 4000);
    if (!topic) return { success: false, error: "Enter the lesson topic." };
    if (!week) return { success: false, error: "Enter the week (e.g. Week 3)." };
    if (!objectives) return { success: false, error: "Write the learning objectives." };
    if (!activities) return { success: false, error: "Describe the lesson activities." };
    const [subject, cls, staff] = await Promise.all([
      prisma.subject.findFirst({ where: { id: input.subjectId, tenantId }, select: { id: true } }),
      prisma.class.findFirst({ where: { id: input.classId, tenantId }, select: { id: true } }),
      prisma.staff.findFirst({ where: { id: input.staffId, tenantId, status: "ACTIVE" }, select: { id: true } }),
    ]);
    if (!subject) return { success: false, error: "Choose a subject." };
    if (!cls) return { success: false, error: "Choose a class." };
    if (!staff) return { success: false, error: "Choose the teacher." };
    const data = { subjectId: subject.id, classId: cls.id, staffId: staff.id, week, topic, objectives, activities, resources: text(input.resources, 2000) || null };
    if (id) {
      const existing = await prisma.lessonPlan.findFirst({ where: { id, tenantId }, select: { id: true, status: true } });
      if (!existing) return { success: false, error: "Lesson plan not found." };
      // Changing an approved plan sends it back for review.
      await prisma.lessonPlan.update({ where: { id }, data: { ...data, ...(existing.status === "APPROVED" ? { status: "PENDING_REVIEW" } : {}) } });
      revalidatePath(PATHS.plans);
      return { success: true, id };
    }
    const plan = await prisma.lessonPlan.create({ data: { tenantId, ...data, status: "DRAFT" } });
    revalidatePath(PATHS.plans);
    return { success: true, id: plan.id };
  } catch (error) {
    console.error("saveLessonPlan error:", error);
    return { success: false, error: "Failed to save the lesson plan." };
  }
}

/** SUBMIT (draft → pending review), APPROVE (pending → approved), RETURN (pending/approved → draft with notes). */
export async function reviewLessonPlan(id: string, action: "SUBMIT" | "APPROVE" | "RETURN", notes?: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const plan = await prisma.lessonPlan.findFirst({ where: { id, tenantId }, select: { id: true, status: true } });
    if (!plan) return { success: false, error: "Lesson plan not found." };
    const reviewNotes = text(notes, 2000) || null;
    if (action === "SUBMIT") {
      if (plan.status !== "DRAFT") return { success: false, error: "Only draft plans can be submitted for review." };
      await prisma.lessonPlan.update({ where: { id }, data: { status: "PENDING_REVIEW" } });
    } else if (action === "APPROVE") {
      if (plan.status !== "PENDING_REVIEW") return { success: false, error: "Only plans awaiting review can be approved." };
      await prisma.lessonPlan.update({ where: { id }, data: { status: "APPROVED", reviewNotes } });
    } else if (action === "RETURN") {
      if (plan.status === "DRAFT") return { success: false, error: "This plan is already a draft." };
      if (!reviewNotes) return { success: false, error: "Say what needs to change before returning the plan." };
      await prisma.lessonPlan.update({ where: { id }, data: { status: "DRAFT", reviewNotes } });
    } else {
      return { success: false, error: "Unknown action." };
    }
    revalidatePath(PATHS.plans);
    revalidatePath("/dashboard/academics/curriculum");
    return { success: true };
  } catch (error) {
    console.error("reviewLessonPlan error:", error);
    return { success: false, error: "Failed to update the lesson plan." };
  }
}

export async function deleteLessonPlan(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.lessonPlan.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Lesson plan not found." };
    revalidatePath(PATHS.plans);
    return { success: true };
  } catch (error) {
    console.error("deleteLessonPlan error:", error);
    return { success: false, error: "Failed to delete the lesson plan." };
  }
}

// ─── Assignments ────────────────────────────────────────────────────────────

async function activeYearId(tenantId: string) {
  const y = await prisma.academicYear.findFirst({ where: { tenantId, isActiveYear: true }, select: { id: true } });
  return y?.id || null;
}

export async function getAssignmentsData() {
  const tenantId = await requireTenantId();
  const yearId = await activeYearId(tenantId);
  const [assignments, subjects, streams, teachers, enrolled, me] = await Promise.all([
    prisma.assignment.findMany({
      where: { tenantId },
      orderBy: { dueDate: "desc" },
      include: {
        subject: { select: { name: true } },
        stream: { select: { name: true, class: { select: { name: true } } } },
        staff: { select: { firstName: true, lastName: true } },
        _count: { select: { submissions: true } },
        submissions: { where: { score: { not: null } }, select: { id: true } },
      },
    }),
    prisma.subject.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.stream.findMany({
      where: { tenantId },
      orderBy: [{ class: { name: "asc" } }, { name: "asc" }],
      select: { id: true, name: true, class: { select: { name: true } } },
    }),
    activeStaffList(tenantId),
    prisma.studentEnrollment.groupBy({
      by: ["streamId"],
      where: { tenantId, ...(yearId ? { academicYearId: yearId } : {}), student: { status: "ACTIVE" } },
      _count: { _all: true },
    }),
    myStaff(tenantId),
  ]);
  const classSize = new Map(enrolled.map((e) => [e.streamId, e._count._all]));
  return {
    assignments: assignments.map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description || "",
      subjectId: a.subjectId,
      streamId: a.streamId,
      staffId: a.staffId,
      subject: a.subject.name,
      streamName: `${a.stream.class.name} ${a.stream.name}`,
      teacher: `${a.staff.firstName} ${a.staff.lastName}`,
      dueDate: a.dueDate.toISOString(),
      maxScore: a.maxScore,
      status: a.status,
      submitted: a._count.submissions,
      graded: a.submissions.length,
      classSize: classSize.get(a.streamId) || 0,
    })),
    subjects,
    streams: streams.map((s) => ({ id: s.id, name: `${s.class.name} ${s.name}` })),
    teachers,
    myStaffId: me?.id || null,
  };
}

type AssignmentInput = { title: string; description?: string; subjectId: string; streamId: string; staffId: string; dueDate: string; maxScore?: number | string | null; status: string };

export async function saveAssignment(id: string | null, input: AssignmentInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const title = text(input.title, 200);
    if (!title) return { success: false, error: "Enter the assignment title." };
    if (!DATE_RE.test(input.dueDate || "")) return { success: false, error: "Choose the due date." };
    const status = ["DRAFT", "PUBLISHED", "CLOSED"].includes(input.status) ? input.status : "DRAFT";
    let maxScore: number | null = null;
    if (input.maxScore !== undefined && input.maxScore !== null && String(input.maxScore).trim() !== "") {
      maxScore = Number(input.maxScore);
      if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1000) return { success: false, error: "Maximum score must be between 1 and 1000." };
    }
    const [subject, stream, staff] = await Promise.all([
      prisma.subject.findFirst({ where: { id: input.subjectId, tenantId }, select: { id: true } }),
      prisma.stream.findFirst({ where: { id: input.streamId, tenantId }, select: { id: true } }),
      prisma.staff.findFirst({ where: { id: input.staffId, tenantId, status: "ACTIVE" }, select: { id: true } }),
    ]);
    if (!subject) return { success: false, error: "Choose a subject." };
    if (!stream) return { success: false, error: "Choose a class stream." };
    if (!staff) return { success: false, error: "Choose the teacher." };
    const data = { title, description: text(input.description, 4000) || null, subjectId: subject.id, streamId: stream.id, staffId: staff.id, dueDate: new Date(`${input.dueDate}T00:00:00`), maxScore, status };
    if (id) {
      const existing = await prisma.assignment.findFirst({
        where: { id, tenantId },
        select: { id: true, streamId: true, maxScore: true, _count: { select: { submissions: true } } },
      });
      if (!existing) return { success: false, error: "Assignment not found." };
      if (existing._count.submissions > 0 && existing.streamId !== stream.id) {
        return { success: false, error: "This assignment already has submissions, so its class can't change." };
      }
      if (maxScore !== null && existing._count.submissions > 0) {
        const over = await prisma.assignmentSubmission.count({ where: { assignmentId: id, score: { gt: maxScore } } });
        if (over) return { success: false, error: `${over} recorded score(s) are above ${maxScore}. Lower those scores first.` };
      }
      await prisma.assignment.update({ where: { id }, data });
      revalidatePath(PATHS.assignments);
      return { success: true, id };
    }
    const a = await prisma.assignment.create({ data: { tenantId, ...data } });
    revalidatePath(PATHS.assignments);
    return { success: true, id: a.id };
  } catch (error) {
    console.error("saveAssignment error:", error);
    return { success: false, error: "Failed to save the assignment." };
  }
}

export async function deleteAssignment(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const a = await prisma.assignment.findFirst({ where: { id, tenantId }, select: { id: true, title: true, _count: { select: { submissions: true } } } });
    if (!a) return { success: false, error: "Assignment not found." };
    if (a._count.submissions > 0) {
      return { success: false, error: `Cannot delete ${a.title}: ${a._count.submissions} student submission(s) are recorded. Close it instead.` };
    }
    await prisma.assignment.delete({ where: { id: a.id } });
    revalidatePath(PATHS.assignments);
    return { success: true };
  } catch (error) {
    console.error("deleteAssignment error:", error);
    return { success: false, error: "Failed to delete the assignment." };
  }
}

/** Class list for an assignment with each student's submission. */
export async function getAssignmentGradebook(assignmentId: string) {
  const tenantId = await requireTenantId();
  const a = await prisma.assignment.findFirst({ where: { id: assignmentId, tenantId }, select: { id: true, title: true, streamId: true, maxScore: true } });
  if (!a) return { success: false as const, error: "Assignment not found." };
  const yearId = await activeYearId(tenantId);
  const [enrollments, subs] = await Promise.all([
    prisma.studentEnrollment.findMany({
      where: { tenantId, streamId: a.streamId, ...(yearId ? { academicYearId: yearId } : {}), student: { status: "ACTIVE" } },
      select: { student: { select: { id: true, admissionNumber: true, firstName: true, lastName: true } } },
      orderBy: [{ student: { firstName: "asc" } }, { student: { lastName: "asc" } }],
    }),
    prisma.assignmentSubmission.findMany({ where: { assignmentId: a.id }, select: { studentId: true, score: true, feedback: true, submittedAt: true } }),
  ]);
  const byStudent = new Map(subs.map((s) => [s.studentId, s]));
  return {
    success: true as const,
    maxScore: a.maxScore,
    rows: enrollments.map(({ student: s }) => {
      const sub = byStudent.get(s.id);
      return {
        studentId: s.id,
        admissionNumber: s.admissionNumber,
        name: `${s.firstName} ${s.lastName}`,
        submitted: !!sub,
        score: sub?.score ?? null,
        feedback: sub?.feedback || "",
      };
    }),
  };
}

export async function saveAssignmentGrades(
  assignmentId: string,
  rows: { studentId: string; submitted: boolean; score?: number | string | null; feedback?: string }[]
): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const a = await prisma.assignment.findFirst({ where: { id: assignmentId, tenantId }, select: { id: true, streamId: true, maxScore: true } });
    if (!a) return { success: false, error: "Assignment not found." };
    const yearId = await activeYearId(tenantId);
    const allowed = new Set(
      (
        await prisma.studentEnrollment.findMany({
          where: { tenantId, streamId: a.streamId, ...(yearId ? { academicYearId: yearId } : {}) },
          select: { studentId: true },
        })
      ).map((e) => e.studentId)
    );
    const clean: { studentId: string; submitted: boolean; score: number | null; feedback: string | null }[] = [];
    for (const r of rows || []) {
      if (!allowed.has(r.studentId)) return { success: false, error: "A student in the list is not in this class." };
      let score: number | null = null;
      if (r.score !== undefined && r.score !== null && String(r.score).trim() !== "") {
        score = Number(r.score);
        if (!Number.isFinite(score) || score < 0) return { success: false, error: "Scores must be zero or more." };
        if (a.maxScore !== null && score > a.maxScore) return { success: false, error: `Scores can't be above the maximum of ${a.maxScore}.` };
      }
      if (score !== null && !r.submitted) return { success: false, error: "Mark the work as submitted before giving it a score." };
      clean.push({ studentId: r.studentId, submitted: !!r.submitted, score, feedback: text(r.feedback, 1000) || null });
    }
    await prisma.$transaction(
      async (tx) => {
        const notSubmitted = clean.filter((r) => !r.submitted).map((r) => r.studentId);
        if (notSubmitted.length) await tx.assignmentSubmission.deleteMany({ where: { assignmentId: a.id, studentId: { in: notSubmitted } } });
        for (const r of clean.filter((r) => r.submitted)) {
          await tx.assignmentSubmission.upsert({
            where: { assignmentId_studentId: { assignmentId: a.id, studentId: r.studentId } },
            create: { assignmentId: a.id, studentId: r.studentId, score: r.score, feedback: r.feedback },
            update: { score: r.score, feedback: r.feedback },
          });
        }
      },
      { maxWait: 15000, timeout: 30000 }
    );
    revalidatePath(PATHS.assignments);
    return { success: true, count: clean.filter((r) => r.submitted).length };
  } catch (error) {
    console.error("saveAssignmentGrades error:", error);
    return { success: false, error: "Failed to save the marks." };
  }
}

// ─── Teaching records ───────────────────────────────────────────────────────

const RECORD_CATEGORIES = ["Scheme of Work", "Record of Work", "Attendance", "Discipline", "Learning Support", "Meetings", "Reports"];

export async function getTeachingRecordsData() {
  const tenantId = await requireTenantId();
  const yearId = await activeYearId(tenantId);
  const [records, teachers, allocations, me] = await Promise.all([
    prisma.teachingRecord.findMany({
      where: { tenantId },
      orderBy: { recordDate: "desc" },
      include: {
        staff: { select: { firstName: true, lastName: true } },
        subjectAllocation: { select: { subject: { select: { name: true } }, stream: { select: { name: true, class: { select: { name: true } } } } } },
      },
    }),
    activeStaffList(tenantId),
    prisma.subjectAllocation.findMany({
      where: { tenantId, ...(yearId ? { academicYearId: yearId } : {}) },
      select: { id: true, staffId: true, subject: { select: { name: true } }, stream: { select: { name: true, class: { select: { name: true } } } } },
      orderBy: [{ subject: { name: "asc" } }],
    }),
    myStaff(tenantId),
  ]);
  return {
    records: records.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      notes: r.notes || "",
      staffId: r.staffId,
      teacher: `${r.staff.firstName} ${r.staff.lastName}`,
      subjectAllocationId: r.subjectAllocationId,
      allocation: r.subjectAllocation ? `${r.subjectAllocation.subject.name} · ${r.subjectAllocation.stream.class.name} ${r.subjectAllocation.stream.name}` : "",
      recordDate: r.recordDate.toISOString(),
      status: r.status,
    })),
    teachers,
    allocations: allocations.map((a) => ({ id: a.id, staffId: a.staffId, label: `${a.subject.name} · ${a.stream.class.name} ${a.stream.name}` })),
    categories: RECORD_CATEGORIES,
    myStaffId: me?.id || null,
  };
}

type RecordInput = { title: string; category: string; notes?: string; staffId: string; subjectAllocationId?: string | null; recordDate: string; status?: string };

export async function saveTeachingRecord(id: string | null, input: RecordInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const title = text(input.title, 200);
    if (!title) return { success: false, error: "Enter a title for the record." };
    if (!RECORD_CATEGORIES.includes(input.category)) return { success: false, error: "Choose a category." };
    if (!DATE_RE.test(input.recordDate || "")) return { success: false, error: "Choose the record date." };
    const staff = await prisma.staff.findFirst({ where: { id: input.staffId, tenantId }, select: { id: true } });
    if (!staff) return { success: false, error: "Choose the teacher." };
    let subjectAllocationId: string | null = null;
    if (input.subjectAllocationId) {
      const alloc = await prisma.subjectAllocation.findFirst({ where: { id: input.subjectAllocationId, tenantId }, select: { id: true, staffId: true } });
      if (!alloc) return { success: false, error: "That class allocation no longer exists." };
      if (alloc.staffId !== staff.id) return { success: false, error: "The linked class must be one this teacher is allocated to." };
      subjectAllocationId = alloc.id;
    }
    const data = {
      title,
      category: input.category,
      notes: text(input.notes, 8000) || null,
      staffId: staff.id,
      subjectAllocationId,
      recordDate: new Date(`${input.recordDate}T00:00:00`),
      status: input.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE",
    };
    if (id) {
      const res = await prisma.teachingRecord.updateMany({ where: { id, tenantId }, data });
      if (res.count === 0) return { success: false, error: "Record not found." };
      revalidatePath(PATHS.records);
      return { success: true, id };
    }
    const rec = await prisma.teachingRecord.create({ data: { tenantId, ...data } });
    revalidatePath(PATHS.records);
    return { success: true, id: rec.id };
  } catch (error) {
    console.error("saveTeachingRecord error:", error);
    return { success: false, error: "Failed to save the record." };
  }
}

export async function deleteTeachingRecord(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.teachingRecord.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Record not found." };
    revalidatePath(PATHS.records);
    return { success: true };
  } catch (error) {
    console.error("deleteTeachingRecord error:", error);
    return { success: false, error: "Failed to delete the record." };
  }
}

// ─── Workspace & header stats ───────────────────────────────────────────────

/** Today's lessons, classes and pending work for one teacher (the signed-in one by default). */
export async function getTeachingWorkspace(staffId?: string | null) {
  const tenantId = await requireTenantId();
  const [me, teachers, tenant, term] = await Promise.all([
    myStaff(tenantId),
    activeStaffList(tenantId),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }),
    prisma.academicTerm.findFirst({ where: { tenantId, isActiveTerm: true }, select: { id: true, name: true } }),
  ]);
  const selected = (staffId && teachers.find((t) => t.id === staffId)?.id) || me?.id || teachers[0]?.id || null;
  const timeZone = tenant?.timezone || "Africa/Nairobi";
  let iso: string;
  try {
    iso = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    iso = new Date().toISOString().slice(0, 10);
  }
  const weekday = ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const yearId = await activeYearId(tenantId);

  if (!selected) return { teachers, selectedStaffId: null, isMe: false, termName: term?.name || null, weekday, today: [], classes: [], counts: { plansPending: 0, plansDraft: 0, assignmentsOpen: 0, toGrade: 0 } };

  const [today, allocations, plansPending, plansDraft, openAssignments] = await Promise.all([
    term
      ? prisma.timetableSlot.findMany({
          where: { tenantId, academicTermId: term.id, staffId: selected, dayOfWeek: weekday },
          include: { period: true, subject: { select: { name: true } }, stream: { select: { id: true, name: true, class: { select: { name: true } } } } },
          orderBy: { period: { startTime: "asc" } },
        })
      : Promise.resolve([]),
    prisma.subjectAllocation.findMany({
      where: { tenantId, staffId: selected, ...(yearId ? { academicYearId: yearId } : {}) },
      select: { id: true, subject: { select: { name: true } }, stream: { select: { id: true, name: true, class: { select: { name: true } }, _count: { select: { enrollments: true } } } } },
      orderBy: [{ stream: { class: { name: "asc" } } }],
    }),
    prisma.lessonPlan.count({ where: { tenantId, staffId: selected, status: "PENDING_REVIEW" } }),
    prisma.lessonPlan.count({ where: { tenantId, staffId: selected, status: "DRAFT" } }),
    prisma.assignment.findMany({
      where: { tenantId, staffId: selected, status: "PUBLISHED" },
      select: { _count: { select: { submissions: true } }, submissions: { where: { score: null }, select: { id: true } } },
    }),
  ]);
  return {
    teachers,
    selectedStaffId: selected,
    isMe: selected === me?.id,
    termName: term?.name || null,
    weekday,
    today: today.map((s) => ({
      id: s.id,
      time: `${s.period.startTime} – ${s.period.endTime}`,
      period: s.period.name,
      subject: s.subject.name,
      stream: `${s.stream.class.name} ${s.stream.name}`,
      streamId: s.stream.id,
      room: s.room || "",
    })),
    classes: allocations.map((a) => ({ id: a.id, subject: a.subject.name, stream: `${a.stream.class.name} ${a.stream.name}`, streamId: a.stream.id, students: a.stream._count.enrollments })),
    counts: {
      plansPending,
      plansDraft,
      assignmentsOpen: openAssignments.length,
      toGrade: openAssignments.reduce((n, a) => n + a.submissions.length, 0),
    },
  };
}

export async function getTeachingStats() {
  const tenantId = await requireTenantId();
  const yearId = await activeYearId(tenantId);
  const [teachers, plansThisWeek, openAssignments, records] = await Promise.all([
    prisma.subjectAllocation.findMany({ where: { tenantId, ...(yearId ? { academicYearId: yearId } : {}) }, distinct: ["staffId"], select: { staffId: true } }),
    prisma.lessonPlan.count({ where: { tenantId, updatedAt: { gte: new Date(Date.now() - 7 * 86400000) } } }),
    prisma.assignment.count({ where: { tenantId, status: "PUBLISHED" } }),
    prisma.teachingRecord.count({ where: { tenantId, status: "ACTIVE" } }),
  ]);
  return { activeTeachers: teachers.length, plansThisWeek, openAssignments, records };
}
