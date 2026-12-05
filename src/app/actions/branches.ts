"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { LevelType } from "@prisma/client";
import { requireTenantId } from "@/lib/tenant";

const LEVELS = Object.values(LevelType) as string[];
const STATUSES = ["Active", "Full", "Onboarding", "Inactive"];

function revalidateBranches() {
  revalidatePath("/dashboard/registration/school-structure/branches");
  revalidatePath("/dashboard/settings/school", "layout");
}

type BranchInput = {
  name: string;
  address?: string;
  head?: string;
  capacity?: number | string;
  status?: string;
  founded?: string;
  levelTypes?: string[];
};

function cleanBranch(data: BranchInput) {
  const name = String(data.name || "").trim();
  if (!name) return { error: "Branch name is required." };
  const levelTypes = (data.levelTypes || []).filter((l) => LEVELS.includes(l));
  if (levelTypes.length === 0) return { error: "Select at least one level." };
  let capacity: number | null = null;
  if (data.capacity !== undefined && data.capacity !== null && data.capacity !== "") {
    capacity = Number(data.capacity);
    if (!Number.isInteger(capacity) || capacity < 0) return { error: "Capacity must be a whole number." };
  }
  const status = STATUSES.includes(String(data.status)) ? String(data.status) : "Active";
  const founded = String(data.founded || "").trim() || null;
  if (founded && !/^\d{4}$/.test(founded)) return { error: "Founded year must be a 4-digit year." };
  return {
    data: {
      name,
      levelTypes: levelTypes as LevelType[],
      address: String(data.address || "").trim() || null,
      head: String(data.head || "").trim() || null,
      capacity,
      status,
      founded,
    },
  };
}

async function nameTaken(tenantId: string, name: string, exceptId?: string) {
  const existing = await prisma.branch.findFirst({
    where: { tenantId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  return !!existing;
}

function friendly(error: any, fallback: string) {
  if (error?.code === "P2002") return "A branch with that name already exists.";
  console.error(fallback, error);
  return fallback;
}

// tenantId argument is ignored; the tenant always comes from the session.
export async function getBranches(_tenantId?: string) {
  try {
    const tenantId = await requireTenantId();
    const branches = await prisma.branch.findMany({
      where: { tenantId },
      orderBy: { name: "asc" },
      include: { _count: { select: { classes: true, tenantUsers: true } } },
    });
    const enrolment = await prisma.studentEnrollment.groupBy({
      by: ["classId"],
      where: { tenantId },
      _count: { _all: true },
    });
    const classes = await prisma.class.findMany({ where: { tenantId }, select: { id: true, branchId: true } });
    const byBranch: Record<string, number> = {};
    for (const row of enrolment) {
      const branchId = classes.find((c) => c.id === row.classId)?.branchId;
      if (branchId) byBranch[branchId] = (byBranch[branchId] || 0) + row._count._all;
    }
    return { success: true, data: branches.map((b) => ({ ...b, current: byBranch[b.id] || 0 })) };
  } catch (error) {
    console.error("Error fetching branches:", error);
    return { success: false, error: "Failed to fetch branches" };
  }
}

export async function createBranch(data: BranchInput & { tenantId?: string }) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanBranch(data);
    if ("error" in v) return { success: false, error: v.error };
    if (await nameTaken(tenantId, v.data!.name)) return { success: false, error: "A branch with that name already exists." };
    const branch = await prisma.branch.create({ data: { ...v.data!, tenantId } });
    revalidateBranches();
    return { success: true, data: branch };
  } catch (error) {
    return { success: false, error: friendly(error, "Failed to create branch") };
  }
}

export async function updateBranch(id: string, data: BranchInput) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanBranch(data);
    if ("error" in v) return { success: false, error: v.error };
    if (await nameTaken(tenantId, v.data!.name, id)) return { success: false, error: "A branch with that name already exists." };
    const res = await prisma.branch.updateMany({ where: { id, tenantId }, data: v.data! });
    if (res.count === 0) return { success: false, error: "Branch not found." };
    revalidateBranches();
    return { success: true };
  } catch (error) {
    return { success: false, error: friendly(error, "Failed to update branch") };
  }
}

export async function deleteBranch(id: string) {
  try {
    const tenantId = await requireTenantId();
    const branch = await prisma.branch.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { classes: true, tenantUsers: true } } },
    });
    if (!branch) return { success: false, error: "Branch not found." };
    if (branch._count.classes > 0 || branch._count.tenantUsers > 0) {
      return {
        success: false,
        error: `Cannot delete "${branch.name}": it still has ${branch._count.classes} class(es) and ${branch._count.tenantUsers} staff account(s) assigned. Move them first.`,
      };
    }
    await prisma.branch.delete({ where: { id: branch.id } });
    revalidateBranches();
    return { success: true };
  } catch (error) {
    return { success: false, error: friendly(error, "Failed to delete branch") };
  }
}
