"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const STATUSES = ["PRESENT", "ABSENT", "LEAVE"];

function dayRange(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return { gte: start, lte: end };
}

function fail(e: unknown) {
  return { success: false as const, error: e instanceof Error ? e.message : "Something went wrong." };
}

export async function getAttendance(date: Date) {
  try {
    const actor = await getActor();
    const records = await prisma.boardingAttendance.findMany({
      where: { tenantId: actor.tenantId, date: dayRange(date) },
      select: { id: true, studentId: true, status: true, notes: true, updatedAt: true },
      orderBy: { createdAt: "desc" },
    });
    return { success: true as const, data: records };
  } catch (error) {
    return fail(error);
  }
}

export async function markAttendance(data: { studentId: string; status: string; notes?: string }) {
  try {
    if (!STATUSES.includes(data.status)) throw new Error("Choose Present, Absent or Leave.");
    const actor = await getActor();
    const t = actor.tenantId;
    // Only students with an active bed in this school can be marked.
    const alloc = await prisma.hostelAllocation.findFirst({ where: { tenantId: t, studentId: data.studentId, status: "ACTIVE" } });
    if (!alloc) throw new Error("This student has no active hostel allocation.");

    const existing = await prisma.boardingAttendance.findFirst({ where: { tenantId: t, studentId: data.studentId, date: dayRange(new Date()) } });
    let id: string;
    if (existing) {
      await prisma.boardingAttendance.updateMany({
        where: { id: existing.id, tenantId: t },
        data: { status: data.status, notes: data.notes ?? existing.notes, ...stampUpdate(actor) },
      });
      id = existing.id;
      await audit(actor, "UPDATE", "BoardingAttendance", id, { studentId: data.studentId, status: data.status });
    } else {
      const created = await prisma.boardingAttendance.create({
        data: { tenantId: t, ...stampCreate(actor), studentId: data.studentId, status: data.status, notes: data.notes, date: new Date() },
      });
      id = created.id;
      await audit(actor, "CREATE", "BoardingAttendance", id, { studentId: data.studentId, status: data.status });
    }
    const record = await prisma.boardingAttendance.findFirst({
      where: { id, tenantId: t },
      select: { id: true, studentId: true, status: true, notes: true, updatedAt: true },
    });
    return { success: true as const, data: record! };
  } catch (error) {
    return fail(error);
  }
}

export async function getBoardingStudents() {
  try {
    const actor = await getActor();
    const students = await prisma.student.findMany({
      where: { tenantId: actor.tenantId, hostelAllocation: { status: "ACTIVE", tenantId: actor.tenantId } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        admissionNumber: true,
        hostelAllocation: { select: { hostel: { select: { name: true } }, room: { select: { roomNumber: true } } } },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });
    return { success: true as const, data: students };
  } catch (error) {
    return fail(error);
  }
}
