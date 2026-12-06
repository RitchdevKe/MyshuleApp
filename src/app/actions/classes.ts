"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

const REVALIDATE_PATHS = [
  "/dashboard/administration/system/organization",
  "/dashboard/registration/school-structure/classes",
  "/dashboard/academics/curriculum/classes-streams",
  "/dashboard/settings/finance/fee-structures",
];

function revalidateAll() {
  REVALIDATE_PATHS.forEach((p) => revalidatePath(p));
}

type Result = { success: boolean; error?: string; id?: string };

function fail(error: any, fallback: string, duplicate: string): Result {
  if (error?.code === "P2002") return { success: false, error: duplicate };
  console.error(fallback, error);
  return { success: false, error: fallback };
}

export async function getClassesAndStreams() {
  const tenantId = await requireTenantId();
  return await prisma.class.findMany({
    where: { tenantId },
    include: {
      branch: true,
      streams: {
        include: {
          _count: { select: { enrollments: true } },
          classTeacher: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { name: "asc" },
      },
      _count: { select: { enrollments: true } },
    },
    orderBy: { name: "asc" },
  });
}

export async function getBranches() {
  const tenantId = await requireTenantId();
  return await prisma.branch.findMany({ where: { tenantId }, orderBy: { name: "asc" } });
}

async function checkBranch(tenantId: string, branchId: string) {
  return prisma.branch.findFirst({ where: { id: branchId, tenantId }, select: { id: true } });
}

export async function createClass(data: { branchId: string; name: string }): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const name = String(data.name || "").trim();
    if (!name) return { success: false, error: "Class name is required." };
    if (!(await checkBranch(tenantId, data.branchId))) return { success: false, error: "Select a valid branch." };
    const result = await prisma.class.create({ data: { tenantId, branchId: data.branchId, name } });
    revalidateAll();
    return { success: true, id: result.id };
  } catch (error: any) {
    return fail(error, "Failed to create class.", "A class with that name already exists.");
  }
}

export async function updateClass(id: string, data: { branchId: string; name: string }): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const name = String(data.name || "").trim();
    if (!name) return { success: false, error: "Class name is required." };
    if (!(await checkBranch(tenantId, data.branchId))) return { success: false, error: "Select a valid branch." };
    const res = await prisma.class.updateMany({ where: { id, tenantId }, data: { branchId: data.branchId, name } });
    if (res.count === 0) return { success: false, error: "Class not found." };
    revalidateAll();
    return { success: true };
  } catch (error: any) {
    return fail(error, "Failed to update class.", "A class with that name already exists.");
  }
}

export async function deleteClass(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const cls = await prisma.class.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { enrollments: true, streams: true, feeStructures: true } } },
    });
    if (!cls) return { success: false, error: "Class not found." };
    const { enrollments, streams, feeStructures } = cls._count;
    if (enrollments > 0) return { success: false, error: `Cannot delete ${cls.name}: ${enrollments} student enrollment(s) belong to it.` };
    if (streams > 0) return { success: false, error: `Cannot delete ${cls.name}: remove its ${streams} stream(s) first.` };
    if (feeStructures > 0) return { success: false, error: `Cannot delete ${cls.name}: ${feeStructures} fee structure(s) use it.` };
    await prisma.class.delete({ where: { id: cls.id } });
    revalidateAll();
    return { success: true };
  } catch (error: any) {
    return fail(error, "Failed to delete class.", "");
  }
}

function validCapacity(c: any) {
  const n = Number(c);
  return Number.isInteger(n) && n >= 1 && n <= 500 ? n : null;
}

export async function createStream(data: { classId: string; name: string; capacity: number }): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const name = String(data.name || "").trim();
    if (!name) return { success: false, error: "Stream name is required." };
    const capacity = validCapacity(data.capacity);
    if (capacity === null) return { success: false, error: "Capacity must be a whole number between 1 and 500." };
    const cls = await prisma.class.findFirst({ where: { id: data.classId, tenantId }, select: { id: true } });
    if (!cls) return { success: false, error: "Select a valid class." };
    const result = await prisma.stream.create({ data: { tenantId, classId: cls.id, name, capacity } });
    revalidateAll();
    return { success: true, id: result.id };
  } catch (error: any) {
    return fail(error, "Failed to create stream.", "That class already has a stream with this name.");
  }
}

export async function updateStream(id: string, data: { classId: string; name: string; capacity: number }): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const name = String(data.name || "").trim();
    if (!name) return { success: false, error: "Stream name is required." };
    const capacity = validCapacity(data.capacity);
    if (capacity === null) return { success: false, error: "Capacity must be a whole number between 1 and 500." };
    const stream = await prisma.stream.findFirst({ where: { id, tenantId }, include: { _count: { select: { enrollments: true } } } });
    if (!stream) return { success: false, error: "Stream not found." };
    const cls = await prisma.class.findFirst({ where: { id: data.classId, tenantId }, select: { id: true } });
    if (!cls) return { success: false, error: "Select a valid class." };
    if (cls.id !== stream.classId && stream._count.enrollments > 0) {
      return { success: false, error: `Cannot move ${stream.name} to another class: it has ${stream._count.enrollments} enrolled student(s).` };
    }
    await prisma.stream.update({ where: { id: stream.id }, data: { classId: cls.id, name, capacity } });
    revalidateAll();
    return { success: true };
  } catch (error: any) {
    return fail(error, "Failed to update stream.", "That class already has a stream with this name.");
  }
}

export async function deleteStream(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const stream = await prisma.stream.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { enrollments: true, attendanceRegisters: true, allocations: true, timetableSlots: true, assignments: true } } },
    });
    if (!stream) return { success: false, error: "Stream not found." };
    const { enrollments, attendanceRegisters, allocations, timetableSlots, assignments } = stream._count;
    if (timetableSlots > 0) return { success: false, error: `Cannot delete ${stream.name}: it has ${timetableSlots} timetable lesson(s).` };
    if (assignments > 0) return { success: false, error: `Cannot delete ${stream.name}: it has ${assignments} assignment(s).` };
    if (enrollments > 0) return { success: false, error: `Cannot delete ${stream.name}: ${enrollments} student(s) are enrolled in it.` };
    if (attendanceRegisters > 0) return { success: false, error: `Cannot delete ${stream.name}: it has ${attendanceRegisters} attendance register(s).` };
    if (allocations > 0) return { success: false, error: `Cannot delete ${stream.name}: ${allocations} teacher allocation(s) use it.` };
    await prisma.stream.delete({ where: { id: stream.id } });
    revalidateAll();
    return { success: true };
  } catch (error: any) {
    return fail(error, "Failed to delete stream.", "");
  }
}

/** Active teaching staff, for class-teacher and allocation pickers. */
export async function getTeachingStaff() {
  const tenantId = await requireTenantId();
  return prisma.staff.findMany({
    where: { tenantId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, jobTitle: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

/** Assigns (or clears, with null) a stream's class teacher. A teacher leads at most one stream. */
export async function setClassTeacher(streamId: string, staffId: string | null): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const stream = await prisma.stream.findFirst({ where: { id: streamId, tenantId }, select: { id: true } });
    if (!stream) return { success: false, error: "Stream not found." };
    if (staffId) {
      const staff = await prisma.staff.findFirst({
        where: { id: staffId, tenantId, status: "ACTIVE" },
        select: { id: true, firstName: true, lastName: true },
      });
      if (!staff) return { success: false, error: "Select an active staff member." };
      const other = await prisma.stream.findFirst({
        where: { tenantId, classTeacherId: staff.id, id: { not: stream.id } },
        select: { name: true, class: { select: { name: true } } },
      });
      if (other) return { success: false, error: `${staff.firstName} ${staff.lastName} is already class teacher of ${other.class.name} ${other.name}.` };
    }
    await prisma.stream.update({ where: { id: stream.id }, data: { classTeacherId: staffId || null } });
    revalidateAll();
    revalidatePath("/dashboard/student-life/attendance/daily");
    return { success: true };
  } catch (error: any) {
    return fail(error, "Failed to set the class teacher.", "");
  }
}
