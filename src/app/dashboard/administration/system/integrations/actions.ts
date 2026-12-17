"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

async function requireAdminActor() {
  const session = await getSession();
  if (!session?.roleName || !/admin/i.test(session.roleName)) {
    throw new Error("Only school administrators can change integrations.");
  }
  return getActor();
}

/** Gateways for the signed-in school. Secrets never leave the server: only whether they are set. */
export async function getPaymentGateways() {
  const tenantId = await requireTenantId();
  const rows = await prisma.paymentGateway.findMany({ where: { tenantId } });
  return rows.map((g) => ({
    id: g.id,
    providerName: g.providerName,
    isActive: g.isActive,
    paybillNumber: g.paybillNumber,
    hasApiKey: !!g.apiKey,
    hasApiSecret: !!g.apiSecret,
  }));
}

export async function togglePaymentGateway(providerName: string, isActive: boolean) {
  try {
    const actor = await requireAdminActor();
    const existing = await prisma.paymentGateway.findFirst({ where: { tenantId: actor.tenantId, providerName } });
    if (existing) {
      await prisma.paymentGateway.updateMany({
        where: { id: existing.id, tenantId: actor.tenantId },
        data: { isActive, ...stampUpdate(actor) },
      });
      await audit(actor, "UPDATE", "PaymentGateway", existing.id, { providerName, isActive });
    } else {
      const row = await prisma.paymentGateway.create({
        data: { tenantId: actor.tenantId, ...stampCreate(actor), providerName, isActive },
      });
      await audit(actor, "CREATE", "PaymentGateway", row.id, { providerName, isActive });
    }
    revalidatePath("/dashboard/administration/system/integrations");
    revalidatePath("/dashboard/administration/subscription/payment-methods");
    return {
      success: true,
      message: isActive
        ? `${providerName} enabled. Add its API keys under Subscription > Payment Methods before it can take payments.`
        : `${providerName} disabled.`,
    };
  } catch (e: any) {
    return { success: false, message: e?.message || "Could not update the gateway." };
  }
}

/** Not implemented: there is no SMS/email/LMS connector in the system yet. Nothing is saved. */
export async function toggleCommunicationIntegration(provider: string, isActive: boolean) {
  return { success: false, message: `${provider} integration is not available yet. Nothing was changed.` };
}

export async function toggleLMSIntegration(provider: string, isActive: boolean) {
  return { success: false, message: `${provider} integration is not available yet. Nothing was changed.` };
}
