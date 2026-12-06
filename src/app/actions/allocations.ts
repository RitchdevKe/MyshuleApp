"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
const ALLOCATION_PATH = "/dashboard/academics/teaching/allocation";

// ── Fetch helpers ─────────────────────────────────────────────────────────────

export async function getAllocationPageData() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const activeYear = await prisma.academicYear.findFirst({
    where: { tenantId: DEFAULT_TENANT_ID, isActiveYear: true },
  });

  const academicYearId = activeYear?.id ?? "__none__";

  const [rawAllocations, staffList, subjectsList, streamsList, totalStaff] =
    await Promise.all([
      prisma.subjectAllocation.findMany({
        where: { tenantId: DEFAULT_TENANT_ID, academicYearId },
        include: {
          staff: true,
          subject: true,
          stream: { include: { class: true } },
        },
        orderBy: { staff: { firstName: "asc" } },
      }),
      prisma.staff.findMany({
        where: { tenantId: DEFAULT_TENANT_ID, status: "ACTIVE" },
        orderBy: { firstName: "asc" },
      }),
      prisma.subject.findMany({
        where: { tenantId: DEFAULT_TENANT_ID },
        orderBy: { name: "asc" },
      }),
      prisma.stream.findMany({
        where: { tenantId: DEFAULT_TENANT_ID },
        include: { class: true },
        orderBy: { class: { name: "asc" } },
      }),
      prisma.staff.count({
        where: { tenantId: DEFAULT_TENANT_ID, status: "ACTIVE" },
      }),
    ]);

  // Group allocations by staff+subject so each row shows one teacher-subject combo
  // with multiple streams as "classes"
  const groupMap = new Map<
    string,
    {
      id: string; // first allocation id (used for single-stream edits)
      allocationIds: string[];
      staffId: string;
      staffFirstName: string;
      staffLastName: string;
      subjectId: string;
      subjectName: string;
      streams: { allocationId: string; streamId: string; streamName: string; className: string }[];
    }
  >();

  for (const a of rawAllocations) {
    const key = `${a.staffId}::${a.subjectId}`;
    const streamLabel = `${a.stream.class.name} - ${a.stream.name}`;
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        id: a.id,
        allocationIds: [a.id],
        staffId: a.staffId,
        staffFirstName: a.staff.firstName,
        staffLastName: a.staff.lastName,
        subjectId: a.subjectId,
        subjectName: a.subject.name,
        streams: [
          {
            allocationId: a.id,
            streamId: a.streamId,
            streamName: streamLabel,
            className: a.stream.class.name,
          },
        ],
      });
    } else {
      const g = groupMap.get(key)!;
      g.allocationIds.push(a.id);
      g.streams.push({
        allocationId: a.id,
        streamId: a.streamId,
        streamName: streamLabel,
        className: a.stream.class.name,
      });
    }
  }

  const allocations = Array.from(groupMap.values());

  // Compute stats
  // Unique staff who have at least one allocation
  const allocatedStaffIds = new Set(rawAllocations.map((a) => a.staffId));
  const staffWithAllocations = allocatedStaffIds.size;

  // Build per-staff lessons count (each allocation row = 1 stream-subject mapping)
  const staffLessonMap = new Map<string, number>();
  for (const a of rawAllocations) {
    staffLessonMap.set(a.staffId, (staffLessonMap.get(a.staffId) ?? 0) + 1);
  }

  // Status thresholds: <=4 underutilized, 5-12 optimal, >12 overloaded
  let optimalCount = 0;
  let overloadedCount = 0;
  let underutilizedCount = 0;
  for (const count of staffLessonMap.values()) {
    if (count > 12) overloadedCount++;
    else if (count < 5) underutilizedCount++;
    else optimalCount++;
  }

  const stats = {
    totalStaff,
    optimalCount,
    overloadedCount,
    totalAllocations: rawAllocations.length,
  };

  // Workload chart data (per staff)
  const workloadData = Array.from(staffLessonMap.entries()).map(
    ([staffId, load]) => {
      const staff = rawAllocations.find((a) => a.staffId === staffId)?.staff;
      const name = staff ? `${staff.firstName}` : "Unknown";
      const color = load > 12 ? "#fb7185" : load < 5 ? "#f59e0b" : "#10b981";
      return { name, load, color };
    }
  );

  return {
    allocations,
    staffList: staffList.map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
    })),
    subjectsList: subjectsList.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
    })),
    streamsList: streamsList.map((s) => ({
      id: s.id,
      name: s.name,
      className: s.class.name,
      label: `${s.class.name} - ${s.name}`,
    })),
    academicYearId,
    stats,
    workloadData,
  };
}

// ── Validation ────────────────────────────────────────────────────────────────

type AllocationInput = { staffId: string; subjectId: string; streamIds: string[]; academicYearId: string };

async function checkAllocation(tenantId: string, data: AllocationInput) {
  const streamIds = [...new Set((data.streamIds || []).filter(Boolean))];
  if (!data.staffId) return { error: "Choose a teacher." };
  if (!data.subjectId) return { error: "Choose a subject." };
  if (streamIds.length === 0) return { error: "Choose at least one class stream." };
  const [year, staff, subject, streams] = await Promise.all([
    prisma.academicYear.findFirst({ where: { id: data.academicYearId, tenantId }, select: { id: true } }),
    prisma.staff.findFirst({ where: { id: data.staffId, tenantId, status: "ACTIVE" }, select: { id: true } }),
    prisma.subject.findFirst({ where: { id: data.subjectId, tenantId }, select: { id: true, name: true } }),
    prisma.stream.findMany({ where: { id: { in: streamIds }, tenantId }, select: { id: true, name: true, class: { select: { name: true } } } }),
  ]);
  if (!year) return { error: "There is no active academic year. Set one in the school calendar first." };
  if (!staff) return { error: "Choose an active teacher." };
  if (!subject) return { error: "Choose a valid subject." };
  if (streams.length !== streamIds.length) return { error: "One of the selected streams no longer exists." };
  return { streamIds, subject, streams };
}

/** Another teacher already teaching this subject to one of these streams this year. */
async function subjectTakenBy(tenantId: string, data: AllocationInput, streamIds: string[], ignoreIds: string[] = []) {
  return prisma.subjectAllocation.findFirst({
    where: {
      tenantId,
      academicYearId: data.academicYearId,
      subjectId: data.subjectId,
      streamId: { in: streamIds },
      staffId: { not: data.staffId },
      id: { notIn: ignoreIds },
    },
    select: { staff: { select: { firstName: true, lastName: true } }, stream: { select: { name: true, class: { select: { name: true } } } } },
  });
}

// ── Create ────────────────────────────────────────────────────────────────────

export async function createAllocation(data: AllocationInput) {
  try {
    const tenantId = await requireTenantId();
    const v = await checkAllocation(tenantId, data);
    if ("error" in v) return { success: false, error: v.error };
    const taken = await subjectTakenBy(tenantId, data, v.streamIds);
    if (taken) {
      return { success: false, error: `${taken.staff.firstName} ${taken.staff.lastName} already teaches ${v.subject.name} to ${taken.stream.class.name} ${taken.stream.name}.` };
    }
    const res = await prisma.subjectAllocation.createMany({
      data: v.streamIds.map((streamId) => ({ tenantId, academicYearId: data.academicYearId, staffId: data.staffId, subjectId: data.subjectId, streamId })),
      skipDuplicates: true,
    });
    if (res.count === 0) return { success: false, error: "This teacher already has that subject in the selected streams." };
    revalidatePath(ALLOCATION_PATH);
    return { success: true, count: res.count };
  } catch (error: any) {
    console.error("Failed to create allocation:", error);
    return { success: false, error: "Failed to save the allocation." };
  }
}

// ── Update ────────────────────────────────────────────────────────────────────
// Replaces a teacher's subject allocation with the new set of streams.

export async function updateAllocation(data: AllocationInput & { oldAllocationIds: string[] }) {
  try {
    const tenantId = await requireTenantId();
    const v = await checkAllocation(tenantId, data);
    if ("error" in v) return { success: false, error: v.error };
    const old = await prisma.subjectAllocation.findMany({ where: { id: { in: data.oldAllocationIds || [] }, tenantId }, select: { id: true } });
    if (old.length === 0) return { success: false, error: "Allocation not found." };
    const oldIds = old.map((o) => o.id);
    const taken = await subjectTakenBy(tenantId, data, v.streamIds, oldIds);
    if (taken) {
      return { success: false, error: `${taken.staff.firstName} ${taken.staff.lastName} already teaches ${v.subject.name} to ${taken.stream.class.name} ${taken.stream.name}.` };
    }
    await prisma.$transaction(
      async (tx) => {
        await tx.subjectAllocation.deleteMany({ where: { id: { in: oldIds }, tenantId } });
        await tx.subjectAllocation.createMany({
          data: v.streamIds.map((streamId) => ({ tenantId, academicYearId: data.academicYearId, staffId: data.staffId, subjectId: data.subjectId, streamId })),
          skipDuplicates: true,
        });
      },
      { maxWait: 15000, timeout: 30000 }
    );
    revalidatePath(ALLOCATION_PATH);
    return { success: true };
  } catch (error: any) {
    console.error("Failed to update allocation:", error);
    return { success: false, error: "Failed to update the allocation." };
  }
}

// ── Delete ────────────────────────────────────────────────────────────────────

export async function deleteAllocation(allocationIds: string[]) {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.subjectAllocation.deleteMany({ where: { id: { in: allocationIds || [] }, tenantId } });
    if (res.count === 0) return { success: false, error: "Allocation not found." };
    revalidatePath(ALLOCATION_PATH);
    return { success: true };
  } catch (error: any) {
    console.error("Failed to delete allocation:", error);
    return { success: false, error: "Failed to delete the allocation." };
  }
}
