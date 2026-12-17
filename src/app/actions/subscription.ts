"use server";

/**
 * Platform subscription for the signed-in school (plan, payment gateways, history).
 * Never creates or changes school fee Invoice / Payment rows or ledger entries.
 */

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, audit } from "@/lib/ownership";

async function requireAdminActor() {
  const session = await getSession();
  if (!session?.roleName || !/admin/i.test(session.roleName)) {
    throw new Error("Only school administrators can change subscription settings.");
  }
  return getActor();
}

/** Shows only the last 4 characters of a secret; the full value never leaves the server. */
function mask(v: string | null | undefined) {
  if (!v) return null;
  return v.length <= 4 ? "****" : `****${v.slice(-4)}`;
}

export async function getSubscriptionDetails() {
  const tenantId = await requireTenantId();
  return prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      name: true,
      status: true,
      subscriptionPlan: true,
      createdAt: true,
      subscriptions: { include: { module: true } },
    },
  });
}

export async function getPaymentMethods() {
  const tenantId = await requireTenantId();
  const gateways = await prisma.paymentGateway.findMany({ where: { tenantId }, orderBy: { providerName: "asc" } });
  return gateways.map((g) => ({
    id: g.id,
    providerName: g.providerName,
    paybillNumber: g.paybillNumber,
    isActive: g.isActive,
    apiKey: mask(g.apiKey),
    apiSecret: mask(g.apiSecret),
  }));
}

export async function addPaymentMethod(data: { providerName: string; apiKey?: string; apiSecret?: string; paybillNumber?: string }) {
  try {
    const actor = await requireAdminActor();
    const providerName = (data.providerName || "").trim();
    if (!providerName) return { success: false, message: "Choose a provider." };
    const paybillNumber = data.paybillNumber?.trim() || null;
    if (paybillNumber && !/^\d{5,10}$/.test(paybillNumber)) return { success: false, message: "Paybill / till number must be 5-10 digits." };
    const row = await prisma.paymentGateway.create({
      data: {
        tenantId: actor.tenantId,
        ...stampCreate(actor),
        providerName,
        apiKey: data.apiKey?.trim() || null,
        apiSecret: data.apiSecret?.trim() || null,
        paybillNumber,
        isActive: true,
      },
    });
    await audit(actor, "CREATE", "PaymentGateway", row.id, { providerName, paybillNumber });
    revalidatePath("/dashboard/administration/subscription/payment-methods");
    return { success: true, message: `${providerName} added.` };
  } catch (e: any) {
    return { success: false, message: e?.message || "Could not add the payment method." };
  }
}

export async function deletePaymentMethod(id: string) {
  try {
    const actor = await requireAdminActor();
    const row = await prisma.paymentGateway.findFirst({ where: { id, tenantId: actor.tenantId }, select: { providerName: true } });
    if (!row) return { success: false, message: "Payment method not found." };
    await prisma.paymentGateway.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "PaymentGateway", id, { providerName: row.providerName });
    revalidatePath("/dashboard/administration/subscription/payment-methods");
    return { success: true, message: `${row.providerName} removed.` };
  } catch (e: any) {
    return { success: false, message: e?.message || "Could not remove the payment method." };
  }
}

/**
 * Platform billing history. There is no platform-invoice table yet, so this is empty.
 * (It used to list the school's FEE invoices, which are not subscription billing.)
 */
export async function getBillingHistory(): Promise<{ id: string; invoiceNumber: string; issueDate: Date; totalAmount: number; status: string; payments: { amount: number }[] }[]> {
  await requireTenantId();
  return [];
}

export async function getAvailablePlans() {
  // Plan catalogue. Prices are not set in the system yet (agreed with the MY SHULE team), so none are shown.
  return [
    { id: "plan-free", name: "Free", price: null as number | null, features: ["Core modules", "Basic support"], modules: [] as string[] },
    { id: "plan-pro", name: "Professional", price: null as number | null, features: ["All core modules", "Priority support", "Finance module"], modules: [] as string[] },
    { id: "plan-business", name: "Business", price: null as number | null, features: ["All modules", "Phone support", "Custom domain"], modules: [] as string[] },
    { id: "plan-enterprise", name: "Enterprise", price: null as number | null, features: ["Everything in Business", "Dedicated account manager", "Custom integrations"], modules: [] as string[] },
  ];
}

export async function upgradePlan(planId: string) {
  const planMap: Record<string, string> = {
    "plan-free": "Free",
    "plan-pro": "Professional",
    "plan-business": "Business",
    "plan-enterprise": "Enterprise",
  };
  const planName = planMap[planId];
  if (!planName) return { success: false, message: "Unknown plan." };
  try {
    const actor = await requireAdminActor();
    const before = await prisma.tenant.findUnique({ where: { id: actor.tenantId }, select: { subscriptionPlan: true } });
    await prisma.tenant.update({ where: { id: actor.tenantId }, data: { subscriptionPlan: planName } });
    await audit(actor, "UPDATE", "Tenant", actor.tenantId, { subscriptionPlan: { from: before?.subscriptionPlan, to: planName } });
    revalidatePath("/dashboard/administration/subscription", "layout");
    revalidatePath("/dashboard/administration/billing", "layout");
    return { success: true, message: `Plan changed to ${planName}. No charge was made.` };
  } catch (e: any) {
    return { success: false, message: e?.message || "Could not change the plan." };
  }
}
