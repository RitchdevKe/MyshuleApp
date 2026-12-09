"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";

/**
 * Student Life > Activities (clubs, sports teams, their members, activity events).
 * Clubs and sports are ExtracurricularActivity rows (activityType CLUB / SPORT) with a patron (Staff);
 * members are ExtracurricularMembership rows. Events & trips are SchoolEvent rows of type
 * Sports / Cultural / Other, so they also appear on the school calendar.
 * Every query is scoped to the signed-in school.
 */

type Result = { success: boolean; error?: string; id?: string };
type Kind = "CLUB" | "SPORT";

const ACTIVITIES_PATH = "/dashboard/student-life/activities";
const MEMBER_ROLES = ["MEMBER", "CAPTAIN", "VICE CAPTAIN", "CHAIRPERSON", "SECRETARY", "TREASURER"];

const EVENT_TYPES = ["Sports", "Cultural", "Other"];
const EVENT_STATUSES = ["SCHEDULED", "CANCELLED", "COMPLETED"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function revalidateActivities() {
  revalidatePath(ACTIVITIES_PATH, "layout");
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function kindLabel(kind: Kind) {
  return kind === "CLUB" ? "club" : "team";
}

// ─── Header stats & overview ────────────────────────────────────────────────

export async function getActivitiesLayoutStats() {
  try {
    const tenantId = await requireTenantId();
    const today = startOfToday();
    const in30 = new Date(today.getTime() + 30 * 86400000);
    const [activeClubs, sportsTeams, upcomingEvents, athletes] = await Promise.all([
      prisma.extracurricularActivity.count({ where: { tenantId, activityType: "CLUB" } }),
      prisma.extracurricularActivity.count({ where: { tenantId, activityType: "SPORT" } }),
      prisma.schoolEvent.count({ where: { tenantId, type: { in: EVENT_TYPES }, status: "SCHEDULED", date: { gte: today, lte: in30 } } }),
      prisma.extracurricularMembership.groupBy({
        by: ["studentId"],
        where: { activity: { tenantId, activityType: "SPORT" } },
      }),
    ]);
    return { activeClubs, sportsTeams, upcomingEvents, studentAthletes: athletes.length };
  } catch (error) {
    console.error("getActivitiesLayoutStats error:", error);
    return { activeClubs: 0, sportsTeams: 0, upcomingEvents: 0, studentAthletes: 0 };
  }
}

export async function getActivitiesOverview() {
  const tenantId = await requireTenantId();
  const today = startOfToday();
  const [clubs, sports, memberships, participants, students, upcoming, recentMembers, biggest] = await Promise.all([
    prisma.extracurricularActivity.count({ where: { tenantId, activityType: "CLUB" } }),
    prisma.extracurricularActivity.count({ where: { tenantId, activityType: "SPORT" } }),
    prisma.extracurricularMembership.count({ where: { activity: { tenantId } } }),
    prisma.extracurricularMembership.groupBy({ by: ["studentId"], where: { activity: { tenantId } } }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.schoolEvent.findMany({
      where: { tenantId, type: { in: EVENT_TYPES }, status: "SCHEDULED", date: { gte: today } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 6,
      select: { id: true, title: true, type: true, date: true, startTime: true, location: true, audience: true },
    }),
    prisma.extracurricularMembership.findMany({
      where: { activity: { tenantId } },
      orderBy: { joinedDate: "desc" },
      take: 6,
      select: {
        id: true,
        role: true,
        joinedDate: true,
        student: { select: { firstName: true, lastName: true } },
        activity: { select: { name: true, activityType: true } },
      },
    }),
    prisma.extracurricularActivity.findMany({
      where: { tenantId },
      select: { id: true, name: true, activityType: true, _count: { select: { memberships: true } } },
      orderBy: { memberships: { _count: "desc" } },
      take: 5,
    }),
  ]);
  return {
    stats: { clubs, sports, memberships, participants: participants.length, activeStudents: students },
    upcoming: upcoming.map((e) => ({ ...e, date: e.date.toISOString() })),
    recentMembers: recentMembers.map((m) => ({
      id: m.id,
      role: m.role,
      joinedDate: m.joinedDate.toISOString(),
      student: `${m.student.firstName} ${m.student.lastName}`,
      activity: m.activity.name,
      activityType: m.activity.activityType,
    })),
    biggest: biggest.map((a) => ({ id: a.id, name: a.name, activityType: a.activityType, members: a._count.memberships })),
  };
}

// ─── Clubs & sports registry ────────────────────────────────────────────────

export async function getActivityRegistry(kind: Kind) {
  const tenantId = await requireTenantId();
  const [activities, staff, students] = await Promise.all([
    prisma.extracurricularActivity.findMany({
      where: { tenantId, activityType: kind },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        patronId: true,
        createdById: true,
        patron: { select: { firstName: true, lastName: true, jobTitle: true } },
        memberships: {
          orderBy: { joinedDate: "asc" },
          select: {
            id: true,
            role: true,
            joinedDate: true,
            studentId: true,
            student: { select: { firstName: true, lastName: true, admissionNumber: true } },
          },
        },
      },
    }),
    prisma.staff.findMany({
      where: { tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, jobTitle: true },
    }),
    prisma.student.findMany({
      where: { tenantId, status: "ACTIVE" },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, admissionNumber: true },
    }),
  ]);
  const names = await userNames(tenantId, activities.map((a) => a.createdById));
  return {
    activities: activities.map((a) => ({
      id: a.id,
      name: a.name,
      patronId: a.patronId,
      patronName: a.patron ? `${a.patron.firstName} ${a.patron.lastName}` : null,
      addedBy: a.createdById ? names.get(a.createdById) ?? null : null,
      members: a.memberships.map((m) => ({
        id: m.id,
        studentId: m.studentId,
        role: m.role,
        joinedDate: m.joinedDate.toISOString(),
        name: `${m.student.firstName} ${m.student.lastName}`,
        admissionNumber: m.student.admissionNumber,
      })),
    })),
    staff: staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, jobTitle: s.jobTitle })),
    students: students.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, admissionNumber: s.admissionNumber })),
    roles: MEMBER_ROLES,
  };
}

type ActivityInput = { name: string; patronId?: string | null };

async function cleanActivity(tenantId: string, kind: Kind, input: ActivityInput, excludeId?: string) {
  const name = String(input?.name || "").trim().replace(/\s+/g, " ");
  if (!name) return { error: `Enter the ${kindLabel(kind)} name.` };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  const clash = await prisma.extracurricularActivity.findFirst({
    where: { tenantId, activityType: kind, name: { equals: name, mode: "insensitive" }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  if (clash) return { error: `A ${kindLabel(kind)} called "${name}" already exists.` };
  const patronId = input?.patronId || null;
  if (patronId) {
    const patron = await prisma.staff.findFirst({ where: { id: patronId, tenantId }, select: { id: true } });
    if (!patron) return { error: "Choose a patron from this school's staff." };
  }
  return { data: { name, patronId } };
}

export async function createActivity(kind: Kind, input: ActivityInput): Promise<Result> {
  try {
    if (kind !== "CLUB" && kind !== "SPORT") return { success: false, error: "Unknown activity type." };
    const actor = await getActor();
    const v = await cleanActivity(actor.tenantId, kind, input);
    if (!v.data) return { success: false, error: v.error };
    const row = await prisma.extracurricularActivity.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), activityType: kind, ...v.data },
    });
    await audit(actor, "CREATE", "ExtracurricularActivity", row.id, { name: row.name, activityType: kind });
    revalidateActivities();
    return { success: true, id: row.id };
  } catch (error) {
    console.error("createActivity error:", error);
    return { success: false, error: `Could not save the ${kindLabel(kind)}. Please try again.` };
  }
}

export async function updateActivity(id: string, input: ActivityInput): Promise<Result> {
  try {
    const actor = await getActor();
    const existing = await prisma.extracurricularActivity.findFirst({
      where: { id, tenantId: actor.tenantId },
      select: { id: true, activityType: true },
    });
    if (!existing || existing.activityType === "SOCIETY") return { success: false, error: "That activity no longer exists." };
    const kind = existing.activityType as Kind;
    const v = await cleanActivity(actor.tenantId, kind, input, id);
    if (!v.data) return { success: false, error: v.error };
    await prisma.extracurricularActivity.updateMany({
      where: { id, tenantId: actor.tenantId },
      data: { ...v.data, ...stampUpdate(actor) },
    });
    await audit(actor, "UPDATE", "ExtracurricularActivity", id, { name: v.data.name, patronId: v.data.patronId });
    revalidateActivities();
    return { success: true, id };
  } catch (error) {
    console.error("updateActivity error:", error);
    return { success: false, error: "Could not save the changes. Please try again." };
  }
}

export async function deleteActivity(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const existing = await prisma.extracurricularActivity.findFirst({
      where: { id, tenantId: actor.tenantId },
      select: { name: true, activityType: true, _count: { select: { memberships: true } } },
    });
    if (!existing) return { success: false, error: "That activity no longer exists." };
    // Memberships cascade with the activity.
    await prisma.extracurricularActivity.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "ExtracurricularActivity", id, {
      name: existing.name,
      activityType: existing.activityType,
      membersRemoved: existing._count.memberships,
    });
    revalidateActivities();
    return { success: true };
  } catch (error) {
    console.error("deleteActivity error:", error);
    return { success: false, error: "Could not delete it. Please try again." };
  }
}

export async function addActivityMember(activityId: string, studentId: string, role?: string): Promise<Result> {
  try {
    const actor = await getActor();
    if (!studentId) return { success: false, error: "Choose a student." };
    const cleanRole = MEMBER_ROLES.includes(String(role || "").toUpperCase()) ? String(role).toUpperCase() : "MEMBER";
    const [activity, student] = await Promise.all([
      prisma.extracurricularActivity.findFirst({ where: { id: activityId, tenantId: actor.tenantId }, select: { id: true, name: true } }),
      prisma.student.findFirst({ where: { id: studentId, tenantId: actor.tenantId }, select: { id: true, firstName: true, lastName: true } }),
    ]);
    if (!activity) return { success: false, error: "That activity no longer exists." };
    if (!student) return { success: false, error: "Choose a student from this school." };
    const dup = await prisma.extracurricularMembership.findFirst({ where: { activityId, studentId }, select: { id: true } });
    if (dup) return { success: false, error: `${student.firstName} ${student.lastName} is already a member of ${activity.name}.` };
    const row = await prisma.extracurricularMembership.create({
      data: { activityId, studentId, role: cleanRole, ...stampCreate(actor) },
    });
    await audit(actor, "CREATE", "ExtracurricularMembership", row.id, { activity: activity.name, studentId, role: cleanRole });
    revalidateActivities();
    return { success: true, id: row.id };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "That student is already a member." };
    console.error("addActivityMember error:", error);
    return { success: false, error: "Could not add the member. Please try again." };
  }
}

export async function updateActivityMemberRole(membershipId: string, role: string): Promise<Result> {
  try {
    const actor = await getActor();
    const cleanRole = String(role || "").toUpperCase();
    if (!MEMBER_ROLES.includes(cleanRole)) return { success: false, error: "Choose a valid role." };
    const res = await prisma.extracurricularMembership.updateMany({
      where: { id: membershipId, activity: { tenantId: actor.tenantId } },
      data: { role: cleanRole, ...stampUpdate(actor) },
    });
    if (res.count === 0) return { success: false, error: "That membership no longer exists." };
    await audit(actor, "UPDATE", "ExtracurricularMembership", membershipId, { role: cleanRole });
    revalidateActivities();
    return { success: true };
  } catch (error) {
    console.error("updateActivityMemberRole error:", error);
    return { success: false, error: "Could not change the role. Please try again." };
  }
}

export async function removeActivityMember(membershipId: string): Promise<Result> {
  try {
    const actor = await getActor();
    const existing = await prisma.extracurricularMembership.findFirst({
      where: { id: membershipId, activity: { tenantId: actor.tenantId } },
      select: { studentId: true, activity: { select: { name: true } } },
    });
    if (!existing) return { success: false, error: "That membership no longer exists." };
    await prisma.extracurricularMembership.deleteMany({ where: { id: membershipId, activity: { tenantId: actor.tenantId } } });
    await audit(actor, "DELETE", "ExtracurricularMembership", membershipId, { activity: existing.activity.name, studentId: existing.studentId });
    revalidateActivities();
    return { success: true };
  } catch (error) {
    console.error("removeActivityMember error:", error);
    return { success: false, error: "Could not remove the member. Please try again." };
  }
}

// ─── Events & trips (SchoolEvent rows of type Sports / Cultural / Other) ─────

export async function getActivityEvents() {
  const tenantId = await requireTenantId();
  const rows = await prisma.schoolEvent.findMany({
    where: { tenantId, type: { in: EVENT_TYPES } },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  const names = await userNames(tenantId, rows.map((r) => r.createdById));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type,
    date: r.date.toISOString(),
    startTime: r.startTime,
    endTime: r.endTime,
    location: r.location,
    audience: r.audience,
    description: r.description,
    status: r.status,
    addedBy: r.createdById ? names.get(r.createdById) ?? null : null,
  }));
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

function toMin(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function cleanEvent(input: EventInput) {
  const title = String(input?.title || "").trim();
  if (!title) return { error: "Enter the event title." };
  if (title.length > 120) return { error: "Keep the title under 120 characters." };
  if (!EVENT_TYPES.includes(input.type)) return { error: "Choose the event type." };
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
      type: input.type,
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

function revalidateEvents() {
  revalidateActivities();
  revalidatePath("/dashboard/academics/scheduling", "layout");
}

export async function createActivityEvent(input: EventInput): Promise<Result> {
  try {
    const actor = await getActor();
    const v = cleanEvent(input);
    if (!v.data) return { success: false, error: v.error };
    // SchoolEvent has createdById only (no updatedById / department yet).
    const row = await prisma.schoolEvent.create({ data: { tenantId: actor.tenantId, createdById: actor.userId, ...v.data } });
    await audit(actor, "CREATE", "SchoolEvent", row.id, { title: row.title, type: row.type, date: input.date });
    revalidateEvents();
    return { success: true, id: row.id };
  } catch (error) {
    console.error("createActivityEvent error:", error);
    return { success: false, error: "Could not save the event. Please try again." };
  }
}

export async function updateActivityEvent(id: string, input: EventInput): Promise<Result> {
  try {
    const actor = await getActor();
    const v = cleanEvent(input);
    if (!v.data) return { success: false, error: v.error };
    const res = await prisma.schoolEvent.updateMany({
      where: { id, tenantId: actor.tenantId, type: { in: EVENT_TYPES } },
      data: v.data,
    });
    if (res.count === 0) return { success: false, error: "That event no longer exists." };
    await audit(actor, "UPDATE", "SchoolEvent", id, { title: v.data.title, status: v.data.status, date: input.date });
    revalidateEvents();
    return { success: true, id };
  } catch (error) {
    console.error("updateActivityEvent error:", error);
    return { success: false, error: "Could not save the changes. Please try again." };
  }
}

export async function deleteActivityEvent(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const existing = await prisma.schoolEvent.findFirst({
      where: { id, tenantId: actor.tenantId, type: { in: EVENT_TYPES } },
      select: { title: true },
    });
    if (!existing) return { success: false, error: "That event no longer exists." };
    await prisma.schoolEvent.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "SchoolEvent", id, { title: existing.title });
    revalidateEvents();
    return { success: true };
  } catch (error) {
    console.error("deleteActivityEvent error:", error);
    return { success: false, error: "Could not delete the event. Please try again." };
  }
}

// ─── Participation (derived from memberships) ───────────────────────────────

export async function getParticipation() {
  const tenantId = await requireTenantId();
  const students = await prisma.student.findMany({
    where: { tenantId, status: "ACTIVE" },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    select: {
      id: true,
      firstName: true,
      lastName: true,
      admissionNumber: true,
      enrollments: {
        orderBy: { academicYear: { startDate: "desc" } },
        take: 1,
        select: { class: { select: { name: true } }, stream: { select: { name: true } } },
      },
      extracurricularMemberships: {
        where: { activity: { tenantId } },
        select: { role: true, activity: { select: { name: true, activityType: true } } },
      },
    },
  });
  return students.map((s) => {
    const enr = s.enrollments[0];
    return {
      id: s.id,
      name: `${s.firstName} ${s.lastName}`,
      admissionNumber: s.admissionNumber,
      className: enr ? `${enr.class.name}${enr.stream?.name ? ` ${enr.stream.name}` : ""}` : null,
      clubs: s.extracurricularMemberships.filter((m) => m.activity.activityType !== "SPORT").map((m) => m.activity.name),
      sports: s.extracurricularMemberships.filter((m) => m.activity.activityType === "SPORT").map((m) => m.activity.name),
      leadershipRoles: s.extracurricularMemberships.filter((m) => m.role !== "MEMBER").map((m) => `${m.role} - ${m.activity.name}`),
    };
  });
}
