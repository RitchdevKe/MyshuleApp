"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampUpdate, audit } from "@/lib/ownership";

/** Approves or rejects a pending budget request; who decided and when is kept on the approval (updatedById/updatedAt) and in the audit log. */
export async function decideApproval(id: string, decision: "APPROVED" | "REJECTED", notes: string) {
  const actor = await getActor();
  if (decision !== "APPROVED" && decision !== "REJECTED") return { success: false as const, error: "Invalid decision." };
  if (decision === "REJECTED" && !notes?.trim()) return { success: false as const, error: "Give a reason for rejecting.", fieldErrors: { notes: "A reason is required to reject." } };
  const a = await prisma.budgetApproval.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!a) return { success: false as const, error: "Approval request not found." };
  if (a.status !== "PENDING") return { success: false as const, error: `This request was already ${a.status.toLowerCase()}.` };
  const note = [a.notes, notes?.trim() ? `${decision === "APPROVED" ? "Approved" : "Rejected"} by ${actor.name}: ${notes.trim()}` : null].filter(Boolean).join("\n");
  await prisma.$transaction([
    prisma.budgetApproval.updateMany({ where: { id, tenantId: actor.tenantId, status: "PENDING" }, data: { status: decision, notes: note || null, ...stampUpdate(actor) } }),
    prisma.budget.updateMany({ where: { id: a.budgetId, tenantId: actor.tenantId }, data: { status: decision, ...stampUpdate(actor) } }),
  ]);
  await audit(actor, decision === "APPROVED" ? "APPROVE" : "REJECT", "Budget", a.budgetId, { approvalId: id, notes: notes?.trim() || null });
  revalidatePath("/dashboard/finance/budget-planning", "layout");
  return { success: true as const, message: decision === "APPROVED" ? "Budget approved." : "Budget rejected and returned to the requester." };
}
