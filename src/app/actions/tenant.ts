"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const PROFILE_FIELDS = ["name", "domainPrefix", "logoUrl", "contactEmail", "contactPhone", "website", "address", "motto", "timezone", "dateFormat", "primaryColor", "secondaryColor"] as const;

/** School profile and branch changes require an admin role. */
async function requireAdminActor() {
  const session = await getSession();
  if (!session?.tenantId) throw new Error("Unauthorized");
  if (!session.roleName || !/admin/i.test(session.roleName)) throw new Error("Only school administrators can change the school profile.");
  return getActor();
}

export async function getTenantProfile() {
  const session = await getSession();
  if (!session?.tenantId) return null;
  return await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    include: {
      branches: true,
    }
  });
}

export async function updateTenantProfile(data: { 
  name?: string; 
  domainPrefix?: string; 
  logoUrl?: string;
  contactEmail?: string;
  contactPhone?: string;
  website?: string;
  address?: string;
  motto?: string;
  timezone?: string;
  dateFormat?: string;
  primaryColor?: string;
  secondaryColor?: string;
}) {
  const actor = await requireAdminActor();
  // Only profile fields may be changed here (never plan/status), whatever the client sends.
  const clean: Record<string, string> = {};
  for (const k of PROFILE_FIELDS) {
    const v = (data as Record<string, unknown>)[k];
    if (typeof v === "string") clean[k] = v;
  }
  const result = await prisma.tenant.update({
    where: { id: actor.tenantId },
    data: clean,
  });
  await audit(actor, "UPDATE", "Tenant", actor.tenantId, { changed: Object.keys(clean) });
  revalidatePath("/", "layout"); // Revalidate entire app since layout depends on it
  return { success: true, result };
}

export async function createBranch(data: { name: string; levelTypes: ("PRE_PRIMARY" | "PRIMARY" | "JUNIOR" | "SENIOR")[] }) {
  const actor = await requireAdminActor();
  const result = await prisma.branch.create({
    data: {
      tenantId: actor.tenantId,
      ...stampCreate(actor),
      name: data.name,
      levelTypes: data.levelTypes,
    }
  });
  await audit(actor, "CREATE", "Branch", result.id, { name: data.name });
  revalidatePath("/dashboard/settings/school");
  return { success: true, id: result.id };
}

export async function updateBranch(id: string, data: { name?: string; levelTypes?: ("PRE_PRIMARY" | "PRIMARY" | "JUNIOR" | "SENIOR")[] }) {
  const actor = await requireAdminActor();
  const res = await prisma.branch.updateMany({
    where: { id, tenantId: actor.tenantId },
    data: { name: data.name, levelTypes: data.levelTypes, ...stampUpdate(actor) },
  });
  if (res.count === 0) throw new Error("Unauthorized");
  await audit(actor, "UPDATE", "Branch", id, { changed: Object.keys(data) });
  revalidatePath("/dashboard/settings/school");
  return { success: true };
}

export async function deleteBranch(id: string) {
  const actor = await requireAdminActor();
  const res = await prisma.branch.deleteMany({ where: { id, tenantId: actor.tenantId } });
  if (res.count === 0) throw new Error("Unauthorized");
  await audit(actor, "DELETE", "Branch", id);
  revalidatePath("/dashboard/settings/school");
  return { success: true };
}
