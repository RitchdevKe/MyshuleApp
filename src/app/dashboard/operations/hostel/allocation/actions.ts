"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const TX = { maxWait: 15000, timeout: 30000 };

export async function getAllocations() {
  const actor = await getActor();
  return await prisma.hostelAllocation.findMany({
    where: { tenantId: actor.tenantId },
    include: { student: true, hostel: true, room: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function getStudentsForDropdown() {
  const actor = await getActor();
  return await prisma.student.findMany({
    select: { id: true, firstName: true, lastName: true, admissionNumber: true, gender: true },
    where: { tenantId: actor.tenantId, status: "ACTIVE", OR: [{ hostelAllocation: null }, { hostelAllocation: { status: { not: "ACTIVE" } } }] },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

export async function getHostelsWithRooms() {
  const actor = await getActor();
  return await prisma.hostel.findMany({
    where: { tenantId: actor.tenantId, status: "ACTIVE" },
    include: {
      rooms: {
        include: { _count: { select: { allocations: { where: { status: "ACTIVE" } } } } },
        orderBy: { roomNumber: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function allocateStudent(data: { studentId: string; hostelId: string; roomId: string }): Promise<{ success: true } | { success: false; error: string }> {
  try {
    if (!data.studentId || !data.hostelId || !data.roomId) throw new Error("Choose a student, hostel and room.");
    const actor = await getActor();
    const t = actor.tenantId;
    const id = await prisma.$transaction(async (tx) => {
      const [student, room] = await Promise.all([
        tx.student.findFirst({ where: { id: data.studentId, tenantId: t }, select: { id: true, status: true, gender: true, firstName: true, lastName: true } }),
        tx.hostelRoom.findFirst({ where: { id: data.roomId, tenantId: t, hostelId: data.hostelId }, include: { hostel: true } }),
      ]);
      if (!student) throw new Error("Student not found.");
      if (student.status !== "ACTIVE") throw new Error("Only active students can be allocated a bed.");
      if (!room) throw new Error("Room not found in the selected hostel.");
      if (room.hostel.status !== "ACTIVE") throw new Error("This hostel is not active.");
      if (room.status === "MAINTENANCE") throw new Error("This room is under maintenance.");
      if (room.hostel.type === "BOYS" && student.gender !== "MALE") throw new Error(`${room.hostel.name} is a boys' hostel.`);
      if (room.hostel.type === "GIRLS" && student.gender !== "FEMALE") throw new Error(`${room.hostel.name} is a girls' hostel.`);

      // Lock the room row so two allocations can't take the last bed at the same time.
      await tx.$executeRaw`SELECT id FROM "HostelRoom" WHERE id = ${room.id} FOR UPDATE`;
      const occupied = await tx.hostelAllocation.count({ where: { tenantId: t, roomId: room.id, status: "ACTIVE" } });
      if (occupied >= room.capacity) throw new Error(`Room ${room.roomNumber} is full (${occupied}/${room.capacity} beds).`);

      // HostelAllocation.studentId is unique: one row per student, re-used after a vacate.
      const existing = await tx.hostelAllocation.findUnique({ where: { studentId: student.id } });
      if (existing && existing.tenantId !== t) throw new Error("Student not found.");
      if (existing?.status === "ACTIVE") throw new Error(`${student.firstName} ${student.lastName} already has an active bed. Vacate it first.`);
      let allocId: string;
      if (existing) {
        await tx.hostelAllocation.updateMany({
          where: { id: existing.id, tenantId: t },
          data: { hostelId: room.hostelId, roomId: room.id, status: "ACTIVE", dateAllocated: new Date(), ...stampUpdate(actor) },
        });
        allocId = existing.id;
      } else {
        const created = await tx.hostelAllocation.create({
          data: { tenantId: t, ...stampCreate(actor), studentId: student.id, hostelId: room.hostelId, roomId: room.id, status: "ACTIVE" },
        });
        allocId = created.id;
      }
      if (occupied + 1 >= room.capacity && room.status !== "FULL") {
        await tx.hostelRoom.updateMany({ where: { id: room.id, tenantId: t }, data: { status: "FULL", ...stampUpdate(actor) } });
      }
      return allocId;
    }, TX);
    await audit(actor, "CREATE", "HostelAllocation", id, { studentId: data.studentId, roomId: data.roomId });
    revalidatePath("/dashboard/operations/hostel", "layout");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to allocate." };
  }
}

export async function vacateAllocation(id: string): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const actor = await getActor();
    const alloc = await prisma.hostelAllocation.findFirst({ where: { id, tenantId: actor.tenantId }, include: { room: true } });
    if (!alloc) throw new Error("Allocation not found.");
    if (alloc.status !== "ACTIVE") throw new Error("This allocation is already vacated.");
    await prisma.$transaction(async (tx) => {
      await tx.hostelAllocation.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "VACATED", ...stampUpdate(actor) } });
      if (alloc.room.status === "FULL") {
        await tx.hostelRoom.updateMany({ where: { id: alloc.roomId, tenantId: actor.tenantId }, data: { status: "AVAILABLE", ...stampUpdate(actor) } });
      }
    }, TX);
    await audit(actor, "UPDATE", "HostelAllocation", id, { status: "VACATED", studentId: alloc.studentId });
    revalidatePath("/dashboard/operations/hostel", "layout");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to vacate." };
  }
}
