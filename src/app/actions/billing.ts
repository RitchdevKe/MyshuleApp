"use server";

/**
 * Platform (SaaS) subscription billing for the signed-in school.
 *
 * This is NOT school fee billing: nothing here may create or change fee Invoice / Payment rows
 * or ledger entries. Fee invoicing and receipting live in Finance (src/app/actions/finance.ts).
 * There is no platform invoice table yet, so platform invoices are reported honestly as "none".
 */

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

const PLANS = ["Free", "Professional", "Business", "Enterprise"];

/** Every billing mutation requires an admin role (Admin / System Admin / SUPER_ADMIN). */
async function requireAdminActor() {
  const session = await getSession();
  if (!session?.roleName || !/admin/i.test(session.roleName)) {
    throw new Error("Only school administrators can change billing settings.");
  }
  return getActor();
}

export async function getBillingOverview() {
  const tenantId = await requireTenantId();
  const [tenant, subscriptions, studentCount, totalModulesCount] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true, subscriptionPlan: true } }),
    prisma.tenantSubscription.findMany({ where: { tenantId, status: "ACTIVE" }, include: { module: true } }),
    prisma.student.count({ where: { tenantId } }),
    prisma.systemModule.count(),
  ]);
  return { subscriptions, studentCount, totalModulesCount, tenant };
}

/** Platform subscription invoices. There is no platform-invoice table yet, so this is always empty (never fee invoices). */
export async function getInvoices(): Promise<{ id: string; invoiceNumber: string; issueDate: Date; totalAmount: number; status: string }[]> {
  await requireTenantId();
  return [];
}

export async function getModuleSubscriptions() {
  const tenantId = await requireTenantId();
  const [allModules, subscriptions] = await Promise.all([
    prisma.systemModule.findMany({ orderBy: { name: "asc" } }),
    prisma.tenantSubscription.findMany({ where: { tenantId } }),
  ]);
  return { allModules, subscriptions };
}

export async function getUsageStats() {
  const tenantId = await requireTenantId();
  const [studentCount, activeStudentCount, staffCount, userCount, invoiceCount] = await Promise.all([
    prisma.student.count({ where: { tenantId } }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.staff.count({ where: { tenantId } }),
    prisma.tenantUser.count({ where: { tenantId } }),
    prisma.invoice.count({ where: { tenantId } }), // read-only: fee invoices raised in Finance
  ]);
  return { studentCount, activeStudentCount, staffCount, userCount, invoiceCount };
}

export async function updatePlan(planName: string) {
  if (!PLANS.includes(planName)) return { success: false, planName, message: "Unknown plan." };
  try {
    const actor = await requireAdminActor();
    const before = await prisma.tenant.findUnique({ where: { id: actor.tenantId }, select: { subscriptionPlan: true } });
    await prisma.tenant.update({ where: { id: actor.tenantId }, data: { subscriptionPlan: planName } });
    await audit(actor, "UPDATE", "Tenant", actor.tenantId, { subscriptionPlan: { from: before?.subscriptionPlan, to: planName } });
    revalidatePath("/dashboard/administration/billing", "layout");
    revalidatePath("/dashboard/administration/subscription", "layout");
    return { success: true, planName, message: `Plan changed to ${planName}. No charge was made: platform billing is arranged with the MY SHULE team.` };
  } catch (e: any) {
    return { success: false, planName, message: e?.message || "Could not change the plan." };
  }
}

export async function activateModule(moduleId: string) {
  try {
    const actor = await requireAdminActor();
    const mod = await prisma.systemModule.findUnique({ where: { id: moduleId }, select: { id: true, name: true } });
    if (!mod) return { success: false, message: "Module not found." };
    const existing = await prisma.tenantSubscription.findFirst({ where: { tenantId: actor.tenantId, moduleId } });
    if (existing) {
      if (existing.status !== "ACTIVE") {
        await prisma.tenantSubscription.updateMany({
          where: { id: existing.id, tenantId: actor.tenantId },
          data: { status: "ACTIVE", ...stampUpdate(actor) },
        });
        await audit(actor, "UPDATE", "TenantSubscription", existing.id, { module: mod.name, status: "ACTIVE" });
      }
    } else {
      const row = await prisma.tenantSubscription.create({
        data: { tenantId: actor.tenantId, moduleId, status: "ACTIVE", ...stampCreate(actor) },
      });
      await audit(actor, "CREATE", "TenantSubscription", row.id, { module: mod.name });
    }
    revalidatePath("/dashboard/administration/billing", "layout");
    return { success: true, message: `${mod.name} activated.` };
  } catch (e: any) {
    return { success: false, message: e?.message || "Could not activate the module." };
  }
}

export async function deactivateModule(moduleId: string) {
  try {
    const actor = await requireAdminActor();
    const mod = await prisma.systemModule.findUnique({ where: { id: moduleId }, select: { name: true, isMandatory: true } });
    if (!mod) return { success: false, message: "Module not found." };
    if (mod.isMandatory) return { success: false, message: `${mod.name} is a core module and cannot be deactivated.` };
    const existing = await prisma.tenantSubscription.findFirst({ where: { tenantId: actor.tenantId, moduleId } });
    if (existing) {
      await prisma.tenantSubscription.deleteMany({ where: { id: existing.id, tenantId: actor.tenantId } });
      await audit(actor, "DELETE", "TenantSubscription", existing.id, { module: mod.name });
    }
    revalidatePath("/dashboard/administration/billing", "layout");
    return { success: true, message: `${mod.name} deactivated.` };
  } catch (e: any) {
    return { success: false, message: e?.message || "Could not deactivate the module." };
  }
}
