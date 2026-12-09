"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";
import { UserError, fail, activeStaffOptions, staffInTenant, staffName } from "../_lib/server";
import { FEEDBACK_CATEGORIES, type FeedbackRow, type ActionResult, type StaffOption } from "../_lib/shared";

const include = {
  sender: { select: { firstName: true, lastName: true } },
  recipient: { select: { firstName: true, lastName: true } },
} as const;

type Loaded = {
  id: string;
  senderId: string;
  recipientId: string;
  category: string;
  content: string;
  likes: number;
  createdAt: Date;
  createdById: string | null;
  sender: { firstName: string; lastName: string };
  recipient: { firstName: string; lastName: string };
};

function toRow(f: Loaded, names: Map<string, string>): FeedbackRow {
  return {
    id: f.id,
    recipientId: f.recipientId,
    recipientName: staffName(f.recipient),
    senderId: f.senderId,
    senderName: staffName(f.sender),
    type: f.category,
    date: f.createdAt.toISOString(),
    content: f.content,
    likes: f.likes,
    addedBy: (f.createdById && names.get(f.createdById)) || "",
  };
}

async function loadRow(tenantId: string, id: string) {
  const f = await prisma.feedback.findFirst({ where: { id, tenantId }, include });
  if (!f) return undefined;
  return toRow(f, await userNames(tenantId, [f.createdById]));
}

/** Feedback list, staff options, and the signed-in user's own Staff id (default sender). */
export async function getFeedbackData(): Promise<{ feedbacks: FeedbackRow[]; staff: StaffOption[]; mySenderId: string }> {
  const { tenantId, userId } = await getActor();
  try {
    const [rows, staff, me] = await Promise.all([
      prisma.feedback.findMany({ where: { tenantId }, include, orderBy: { createdAt: "desc" } }),
      activeStaffOptions(tenantId),
      prisma.staff.findFirst({ where: { tenantId, userId }, select: { id: true } }),
    ]);
    const names = await userNames(tenantId, rows.map((r) => r.createdById));
    return { feedbacks: rows.map((r) => toRow(r, names)), staff, mySenderId: me?.id ?? "" };
  } catch (error) {
    console.error("performance: load feedback failed", error);
    return { feedbacks: [], staff: [], mySenderId: "" };
  }
}

export type FeedbackInput = { id?: string; senderId: string; recipientId: string; category: string; content: string };

export async function saveFeedback(input: FeedbackInput): Promise<ActionResult<FeedbackRow>> {
  const actor = await getActor();
  try {
    const { tenantId } = actor;
    const sender = await staffInTenant(tenantId, input.senderId, "sender", !input.id);
    const recipient = await staffInTenant(tenantId, input.recipientId, "recipient", !input.id);
    if (sender.id === recipient.id) throw new UserError("Sender and recipient must be different people.");
    if (!FEEDBACK_CATEGORIES.includes(input.category as (typeof FEEDBACK_CATEGORIES)[number])) throw new UserError("Choose a category.");
    const content = (input.content ?? "").trim();
    if (content.length < 5) throw new UserError("Write the feedback message (at least 5 characters).");
    if (content.length > 2000) throw new UserError("Feedback is too long (max 2000 characters).");
    const fields = { senderId: sender.id, recipientId: recipient.id, category: input.category, content };

    if (input.id) {
      const res = await prisma.feedback.updateMany({ where: { id: input.id, tenantId }, data: { ...fields, ...stampUpdate(actor) } });
      if (res.count === 0) throw new UserError("Feedback not found.");
      await audit(actor, "UPDATE", "Feedback", input.id, { recipientId: recipient.id, category: input.category });
      return { ok: true, row: await loadRow(tenantId, input.id), message: "Feedback updated." };
    }
    const created = await prisma.feedback.create({ data: { tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "Feedback", created.id, { from: staffName(sender), to: staffName(recipient), category: input.category });
    return { ok: true, row: await loadRow(tenantId, created.id), message: `Feedback sent to ${staffName(recipient)}.` };
  } catch (e) {
    return fail(e, "save the feedback");
  }
}

export async function deleteFeedback(id: string): Promise<ActionResult> {
  const actor = await getActor();
  try {
    const f = await prisma.feedback.findFirst({ where: { id, tenantId: actor.tenantId }, select: { recipientId: true, category: true } });
    if (!f) throw new UserError("Feedback not found.");
    await prisma.feedback.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Feedback", id, f);
    return { ok: true, message: "Feedback deleted." };
  } catch (e) {
    return fail(e, "delete the feedback");
  }
}

export async function likeFeedback(id: string): Promise<ActionResult> {
  const actor = await getActor();
  try {
    const res = await prisma.feedback.updateMany({ where: { id, tenantId: actor.tenantId }, data: { likes: { increment: 1 }, ...stampUpdate(actor) } });
    if (res.count === 0) throw new UserError("Feedback not found.");
    await audit(actor, "LIKE", "Feedback", id);
    return { ok: true };
  } catch (e) {
    return fail(e, "like the feedback");
  }
}
