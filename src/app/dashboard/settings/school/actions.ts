"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";

import { getSession } from "@/lib/auth";

async function getDefaultTenantId() {
  const session = await getSession();
  if (!session?.tenantId) throw new Error("Unauthorized or missing tenant");
  return session.tenantId;
}

function friendlyError(error: any, fallback: string) {
  if (error?.code === "P2002") {
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(", ") : error.meta?.target;
    return target ? `That ${target} is already in use.` : "A record with these details already exists.";
  }
  if (error?.code === "P2003") return "This record is still in use by other data and cannot be removed.";
  return error?.message || fallback;
}

const PROFILE_FIELDS = [
  "name",
  "domainPrefix",
  "motto",
  "timezone",
  "dateFormat",
  "primaryColor",
  "secondaryColor",
  "logoUrl",
  "loginBackgroundUrl",
  "loginDisplayName",
  "showSchoolNameOnLogin",
  "contactEmail",
  "contactPhone",
  "website",
  "address",
] as const;

export async function getSchoolProfile() {
  const tenantId = await getDefaultTenantId();
  return await prisma.tenant.findUnique({
    where: { id: tenantId },
  });
}

export async function updateSchoolProfile(data: any) {
  try {
    const tenantId = await getDefaultTenantId();
    // Only allow known profile fields (never status, subscriptionPlan, etc.)
    const clean: Record<string, any> = {};
    for (const key of PROFILE_FIELDS) {
      if (data && key in data) clean[key] = data[key];
    }
    if ("name" in clean && !String(clean.name || "").trim()) {
      return { success: false, error: "School name is required." };
    }
    if ("domainPrefix" in clean) {
      const prefix = String(clean.domainPrefix || "").trim().toLowerCase();
      if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(prefix)) {
        return { success: false, error: "Domain prefix may only contain letters, numbers and hyphens." };
      }
      clean.domainPrefix = prefix;
    }
    const result = await prisma.tenant.update({
      where: { id: tenantId },
      data: clean,
    });
    revalidatePath("/dashboard/settings/school", "layout");
    return { success: true, result };
  } catch (error: any) {
    console.error("updateSchoolProfile error:", error);
    return { success: false, error: friendlyError(error, "Failed to save") };
  }
}

export async function getBranches() {
  const tenantId = await getDefaultTenantId();
  return await prisma.branch.findMany({
    where: { tenantId: tenantId },
    include: { _count: { select: { classes: true, tenantUsers: true } } },
    orderBy: { name: "asc" },
  });
}

function cleanBranch(data: any) {
  const out: Record<string, any> = {};
  if ("name" in data) out.name = String(data.name || "").trim();
  if ("levelTypes" in data) out.levelTypes = data.levelTypes;
  if ("address" in data) out.address = data.address || null;
  if ("head" in data) out.head = data.head || null;
  if ("capacity" in data) out.capacity = data.capacity === "" || data.capacity == null ? null : Number(data.capacity);
  if ("status" in data) out.status = data.status || "Active";
  return out;
}

export async function createBranch(data: any) {
  try {
    const tenantId = await getDefaultTenantId();
    const clean = cleanBranch(data);
    if (!clean.name) return { success: false, error: "Branch name is required." };
    if (!clean.levelTypes?.length) return { success: false, error: "Select at least one level." };
    const dup = await prisma.branch.findFirst({ where: { tenantId, name: { equals: clean.name, mode: "insensitive" } } });
    if (dup) return { success: false, error: "A branch with that name already exists." };
    const result = await prisma.branch.create({ data: { ...clean, tenantId } as any });
    revalidatePath("/dashboard/settings/school", "layout");
    return { success: true, result };
  } catch (error: any) {
    console.error("createBranch error:", error);
    return { success: false, error: friendlyError(error, "Failed to create branch") };
  }
}

export async function updateBranch(id: string, data: any) {
  try {
    const tenantId = await getDefaultTenantId();
    const clean = cleanBranch(data);
    if ("name" in clean && !clean.name) return { success: false, error: "Branch name is required." };
    if ("levelTypes" in clean && !clean.levelTypes?.length) return { success: false, error: "Select at least one level." };
    if (clean.name) {
      const dup = await prisma.branch.findFirst({ where: { tenantId, id: { not: id }, name: { equals: clean.name, mode: "insensitive" } } });
      if (dup) return { success: false, error: "A branch with that name already exists." };
    }
    const res = await prisma.branch.updateMany({ where: { id, tenantId }, data: clean });
    if (res.count === 0) return { success: false, error: "Branch not found." };
    revalidatePath("/dashboard/settings/school", "layout");
    return { success: true };
  } catch (error: any) {
    console.error("updateBranch error:", error);
    return { success: false, error: friendlyError(error, "Failed to update branch") };
  }
}

export async function deleteBranch(id: string) {
  try {
    const tenantId = await getDefaultTenantId();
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
    revalidatePath("/dashboard/settings/school", "layout");
    return { success: true };
  } catch (error: any) {
    console.error("deleteBranch error:", error);
    return { success: false, error: friendlyError(error, "Failed to delete branch") };
  }
}
