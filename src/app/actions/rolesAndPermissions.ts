"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

// --- Policies ---

export async function getPolicies() {
  const TENANT_ID = await requireTenantId();
  return await prisma.securityPolicy.findMany({
    where: { tenantId: TENANT_ID },
    orderBy: { createdAt: "desc" },
  });
}

export async function createPolicy(data: { name: string; description: string; scope: string }) {
  const TENANT_ID = await requireTenantId();
  await prisma.securityPolicy.create({
    data: {
      tenantId: TENANT_ID,
      name: data.name,
      description: data.description,
      scope: data.scope,
      status: "Active",
    },
  });
  revalidatePath("/dashboard/administration/roles/policies");
}

export async function togglePolicyStatus(id: string, currentStatus: string) {
  const TENANT_ID = await requireTenantId();
  const newStatus = currentStatus === "Active" ? "Inactive" : "Active";
  await prisma.securityPolicy.update({
    where: { id, tenantId: TENANT_ID },
    data: { status: newStatus },
  });
  revalidatePath("/dashboard/administration/roles/policies");
}

// --- Rules ---

export async function getRules() {
  const TENANT_ID = await requireTenantId();
  return await prisma.authorizationRule.findMany({
    where: { tenantId: TENANT_ID },
    orderBy: { createdAt: "desc" },
  });
}

export async function createRule(data: { action: string; trigger: string; approver: string }) {
  const TENANT_ID = await requireTenantId();
  await prisma.authorizationRule.create({
    data: {
      tenantId: TENANT_ID,
      action: data.action,
      trigger: data.trigger,
      approver: data.approver,
      status: "Active",
    },
  });
  revalidatePath("/dashboard/administration/roles/rules");
}

export async function toggleRuleStatus(id: string, currentStatus: string) {
  const TENANT_ID = await requireTenantId();
  const newStatus = currentStatus === "Active" ? "Inactive" : "Active";
  await prisma.authorizationRule.update({
    where: { id, tenantId: TENANT_ID },
    data: { status: newStatus },
  });
  revalidatePath("/dashboard/administration/roles/rules");
}
