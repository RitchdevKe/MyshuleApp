"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

type RoomInput = { hostelId: string; roomNumber: string; capacity: number; type: string; status: string };
const STATUSES = ["AVAILABLE", "FULL", "MAINTENANCE"];

function fail(e: unknown) {
  return { success: false as const, error: e instanceof Error ? e.message : "Something went wrong." };
}

export async function getRooms() {
  try {
    const actor = await getActor();
    const rooms = await prisma.hostelRoom.findMany({
      where: { tenantId: actor.tenantId },
      include: { hostel: true, _count: { select: { allocations: { where: { status: "ACTIVE" } } } } },
      orderBy: { createdAt: "desc" },
    });
    return { success: true as const, data: rooms };
  } catch (error) {
    return fail(error);
  }
}

export async function getHostels() {
  try {
    const actor = await getActor();
    const hostels = await prisma.hostel.findMany({ where: { tenantId: actor.tenantId }, orderBy: { name: "asc" } });
    return { success: true as const, data: hostels };
  } catch (error) {
    return fail(error);
  }
}

async function validate(tenantId: string, data: RoomInput, exceptId?: string) {
  if (!data.hostelId) throw new Error("Choose a hostel.");
  const roomNumber = data.roomNumber?.trim();
  if (!roomNumber) throw new Error("Room number is required.");
  const capacity = Number(data.capacity);
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error("Capacity must be a whole number of at least 1.");
  if (!STATUSES.includes(data.status)) throw new Error("Choose a valid status.");
  const hostel = await prisma.hostel.findFirst({ where: { id: data.hostelId, tenantId } });
  if (!hostel) throw new Error("Hostel not found.");
  const dup = await prisma.hostelRoom.findFirst({
    where: { tenantId, hostelId: data.hostelId, roomNumber: { equals: roomNumber, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
  });
  if (dup) throw new Error(`Room ${roomNumber} already exists in ${hostel.name}.`);
  if (exceptId) {
    const occupied = await prisma.hostelAllocation.count({ where: { tenantId, roomId: exceptId, status: "ACTIVE" } });
    if (capacity < occupied) throw new Error(`Capacity cannot be below the ${occupied} student(s) currently in this room.`);
    const cur = await prisma.hostelRoom.findFirst({ where: { id: exceptId, tenantId }, select: { hostelId: true } });
    if (cur && cur.hostelId !== data.hostelId && occupied > 0) throw new Error("Vacate the students before moving this room to another hostel.");
  }
  return { roomNumber, capacity };
}

export async function createRoom(data: RoomInput & { tenantId?: string }) {
  try {
    const actor = await getActor();
    const { roomNumber, capacity } = await validate(actor.tenantId, data);
    const room = await prisma.hostelRoom.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), hostelId: data.hostelId, roomNumber, capacity, type: data.type, status: data.status },
      include: { hostel: true },
    });
    await audit(actor, "CREATE", "HostelRoom", room.id, { roomNumber, hostelId: data.hostelId });
    revalidatePath("/dashboard/operations/hostel", "layout");
    return { success: true as const, data: room };
  } catch (error) {
    return fail(error);
  }
}

export async function updateRoom(id: string, data: RoomInput) {
  try {
    const actor = await getActor();
    const { roomNumber, capacity } = await validate(actor.tenantId, data, id);
    const res = await prisma.hostelRoom.updateMany({
      where: { id, tenantId: actor.tenantId },
      data: { hostelId: data.hostelId, roomNumber, capacity, type: data.type, status: data.status, ...stampUpdate(actor) },
    });
    if (res.count === 0) throw new Error("Room not found.");
    await audit(actor, "UPDATE", "HostelRoom", id, { roomNumber, capacity, status: data.status });
    revalidatePath("/dashboard/operations/hostel", "layout");
    const room = await prisma.hostelRoom.findFirst({ where: { id, tenantId: actor.tenantId }, include: { hostel: true } });
    return { success: true as const, data: room! };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteRoom(id: string) {
  try {
    const actor = await getActor();
    const room = await prisma.hostelRoom.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!room) throw new Error("Room not found.");
    const active = await prisma.hostelAllocation.count({ where: { tenantId: actor.tenantId, roomId: id, status: "ACTIVE" } });
    if (active > 0) throw new Error(`Cannot delete: ${active} student(s) are still in this room. Vacate them first.`);
    await prisma.$transaction([
      prisma.hostelAllocation.deleteMany({ where: { tenantId: actor.tenantId, roomId: id, status: { not: "ACTIVE" } } }),
      prisma.hostelRoom.deleteMany({ where: { id, tenantId: actor.tenantId } }),
    ]);
    await audit(actor, "DELETE", "HostelRoom", id, { roomNumber: room.roomNumber });
    revalidatePath("/dashboard/operations/hostel", "layout");
    return { success: true as const };
  } catch (error) {
    return fail(error);
  }
}
