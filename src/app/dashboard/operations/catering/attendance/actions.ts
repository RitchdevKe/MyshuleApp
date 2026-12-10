"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const REVALIDATE_PATH = "/dashboard/operations/catering/attendance";
const MEALS = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];
type Res = { success: true; id?: string } | { success: false; error: string };

function dayRange(date?: string) {
  const start = date ? new Date(date) : new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 1);
  return { gte: start, lt: end };
}

export async function getMealAttendances(date?: string) {
  const actor = await getActor();
  const attendances = await prisma.mealAttendance.findMany({
    where: { tenantId: actor.tenantId, date: dayRange(date) },
    include: {
      student: {
        select: {
          firstName: true,
          lastName: true,
          enrollments: { select: { class: { select: { name: true } } }, orderBy: { academicYear: { startDate: "desc" } }, take: 1 },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return attendances.map((a) => ({
    id: a.id,
    studentId: a.studentId,
    studentName: `${a.student.firstName} ${a.student.lastName}`,
    grade: a.student.enrollments[0]?.class?.name ?? "N/A",
    mealType: a.mealType,
    date: a.date.toISOString(),
    status: a.status,
    scanned: a.scanned,
    createdAt: a.createdAt.toISOString(),
  }));
}

export async function getAttendanceStats(date?: string) {
  const actor = await getActor();
  const [totalStudents, attendances] = await Promise.all([
    prisma.student.count({ where: { tenantId: actor.tenantId, status: "ACTIVE" } }),
    prisma.mealAttendance.findMany({ where: { tenantId: actor.tenantId, date: dayRange(date) }, select: { status: true, studentId: true } }),
  ]);
  // Students served at least one meal today (not meal count, so the rate can't pass 100%).
  const served = new Set(attendances.filter((a) => a.status === "PRESENT").map((a) => a.studentId)).size;
  const percentage = totalStudents > 0 ? Math.round((served / totalStudents) * 100) : 0;
  return { totalExpected: totalStudents, served, percentage };
}

export async function getStudentsForDropdown() {
  const actor = await getActor();
  const students = await prisma.student.findMany({
    where: { tenantId: actor.tenantId, status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      admissionNumber: true,
      enrollments: { select: { class: { select: { name: true } } }, orderBy: { academicYear: { startDate: "desc" } }, take: 1 },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return students.map((s) => ({
    id: s.id,
    name: `${s.firstName} ${s.lastName}`,
    admissionNumber: s.admissionNumber,
    grade: s.enrollments[0]?.class?.name ?? "N/A",
  }));
}

const err = (e: unknown): Res => ({ success: false, error: e instanceof Error ? e.message : "Something went wrong." });

function cleanDate(date: string) {
  const d = new Date(date);
  if (!date || Number.isNaN(d.getTime())) throw new Error("Enter a valid date.");
  if (d.getTime() > Date.now() + 24 * 3600 * 1000) throw new Error("Date can't be in the future.");
  return d;
}

export async function createMealAttendance(data: { studentId: string; mealType: string; date: string; status?: string; scanned?: boolean }): Promise<Res> {
  try {
    const actor = await getActor();
    const t = actor.tenantId;
    if (!data.studentId) throw new Error("Choose a student.");
    if (!MEALS.includes(data.mealType)) throw new Error("Choose a valid meal.");
    const date = cleanDate(data.date);
    const student = await prisma.student.findFirst({ where: { id: data.studentId, tenantId: t }, select: { id: true, firstName: true, lastName: true } });
    if (!student) throw new Error("Student not found.");
    const dup = await prisma.mealAttendance.findFirst({ where: { tenantId: t, studentId: student.id, mealType: data.mealType, date: dayRange(data.date) } });
    if (dup) throw new Error(`${student.firstName} ${student.lastName} already has a ${data.mealType.toLowerCase()} record for that day. Edit it instead.`);
    const row = await prisma.mealAttendance.create({
      data: {
        tenantId: t,
        ...stampCreate(actor),
        studentId: student.id,
        mealType: data.mealType,
        date,
        status: data.status === "ABSENT" ? "ABSENT" : "PRESENT",
        scanned: !!data.scanned,
      },
    });
    await audit(actor, "CREATE", "MealAttendance", row.id, { studentId: student.id, mealType: data.mealType, date: data.date });
    revalidatePath(REVALIDATE_PATH);
    return { success: true, id: row.id };
  } catch (e) {
    return err(e);
  }
}

export async function updateMealAttendance(id: string, data: { mealType?: string; date?: string; status?: string; scanned?: boolean }): Promise<Res> {
  try {
    const actor = await getActor();
    const t = actor.tenantId;
    const row = await prisma.mealAttendance.findFirst({ where: { id, tenantId: t } });
    if (!row) throw new Error("Record not found.");
    if (data.mealType && !MEALS.includes(data.mealType)) throw new Error("Choose a valid meal.");
    const date = data.date ? cleanDate(data.date) : undefined;
    const mealType = data.mealType || row.mealType;
    const dup = await prisma.mealAttendance.findFirst({
      where: { tenantId: t, id: { not: id }, studentId: row.studentId, mealType, date: dayRange((date ?? row.date).toISOString()) },
    });
    if (dup) throw new Error("This student already has a record for that meal and day.");
    await prisma.mealAttendance.updateMany({
      where: { id, tenantId: t },
      data: {
        mealType,
        ...(date && { date }),
        ...(data.status && { status: data.status === "ABSENT" ? "ABSENT" : "PRESENT" }),
        ...(data.scanned !== undefined && { scanned: data.scanned }),
        ...stampUpdate(actor),
      },
    });
    await audit(actor, "UPDATE", "MealAttendance", id, { mealType, status: data.status });
    revalidatePath(REVALIDATE_PATH);
    return { success: true, id };
  } catch (e) {
    return err(e);
  }
}

export async function deleteMealAttendance(id: string): Promise<Res> {
  try {
    const actor = await getActor();
    const row = await prisma.mealAttendance.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!row) throw new Error("Record not found.");
    await prisma.mealAttendance.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "MealAttendance", id, { studentId: row.studentId, mealType: row.mealType });
    revalidatePath(REVALIDATE_PATH);
    return { success: true };
  } catch (e) {
    return err(e);
  }
}
