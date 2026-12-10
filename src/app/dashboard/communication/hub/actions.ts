"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const REVALIDATE_PATH = "/dashboard/communication/hub";
const NO_GATEWAY = "Not sent - no SMS/email gateway configured";

type PersonUser = {
  email?: string | null;
  staff?: { firstName: string; lastName: string; tenantId: string }[];
  parents?: { firstName: string; lastName: string; tenantId: string }[];
  students?: { firstName: string; lastName: string; tenantId: string }[];
};

function displayName(u: PersonUser, tenantId: string) {
  const pick = (list?: { firstName: string; lastName: string; tenantId: string }[]) =>
    list?.find((p) => p.tenantId === tenantId);
  const p = pick(u.staff) ?? pick(u.parents) ?? pick(u.students);
  return p ? `${p.firstName} ${p.lastName}` : u.email ?? "Unknown user";
}

const personInclude = {
  staff: { select: { firstName: true, lastName: true, tenantId: true } },
  parents: { select: { firstName: true, lastName: true, tenantId: true } },
  students: { select: { firstName: true, lastName: true, tenantId: true } },
} as const;

/** Conversations of the signed-in user in the signed-in school. */
export async function getConversations() {
  const actor = await getActor();
  const conversations = await prisma.conversation.findMany({
    where: {
      tenantId: actor.tenantId,
      OR: [{ participantOneId: actor.userId }, { participantTwoId: actor.userId }],
    },
    include: {
      participantOne: { include: { ...personInclude, tenantUsers: { where: { tenantId: actor.tenantId }, include: { role: true } } } },
      participantTwo: { include: { ...personInclude, tenantUsers: { where: { tenantId: actor.tenantId }, include: { role: true } } } },
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { lastMessageAt: "desc" },
  });

  return conversations.map((c) => {
    const other = c.participantOneId === actor.userId ? c.participantTwo : c.participantOne;
    const last = c.messages[0];
    return {
      id: c.id,
      sender: displayName(other, actor.tenantId),
      role: other.tenantUsers?.[0]?.role?.name || (other.parents?.some((p) => p.tenantId === actor.tenantId) ? "Parent" : "User"),
      preview: last ? last.content : "No messages yet",
      time: last ? last.createdAt.toISOString() : c.createdAt.toISOString(),
      unread: last ? !last.isRead && last.senderId !== actor.userId : false,
    };
  });
}

/** Messages of one conversation; only if it belongs to this school and the user is a participant. */
export async function getConversationMessages(conversationId: string) {
  const actor = await getActor();
  const conv = await prisma.conversation.findFirst({
    where: {
      id: conversationId,
      tenantId: actor.tenantId,
      OR: [{ participantOneId: actor.userId }, { participantTwoId: actor.userId }],
    },
    select: { id: true },
  });
  if (!conv) return [];

  const messages = await prisma.message.findMany({
    where: { conversationId: conv.id },
    include: { sender: { include: personInclude } },
    orderBy: { createdAt: "asc" },
  });

  // Only messages sent TO me become read when I open the conversation.
  await prisma.message.updateMany({
    where: { conversationId: conv.id, isRead: false, senderId: { not: actor.userId } },
    data: { isRead: true },
  });

  return messages.map((m) => ({
    id: m.id,
    senderId: m.senderId,
    senderName: displayName(m.sender, actor.tenantId),
    content: m.content,
    time: m.createdAt.toISOString(),
    isRead: m.isRead,
  }));
}

/** Users of the signed-in school who can receive an in-app message: system users and parents/guardians. */
export async function getUsersForNewMessage() {
  const actor = await getActor();
  const [tenantUsers, parents] = await Promise.all([
    prisma.tenantUser.findMany({
      where: { tenantId: actor.tenantId, userId: { not: actor.userId } },
      include: { user: { include: personInclude }, role: true },
    }),
    prisma.parent.findMany({
      where: { tenantId: actor.tenantId, userId: { not: actor.userId } },
      select: { userId: true, firstName: true, lastName: true },
    }),
  ]);
  const map = new Map<string, { id: string; name: string; role: string }>();
  for (const tu of tenantUsers) map.set(tu.user.id, { id: tu.user.id, name: displayName(tu.user, actor.tenantId), role: tu.role.name });
  for (const p of parents) if (!map.has(p.userId)) map.set(p.userId, { id: p.userId, name: `${p.firstName} ${p.lastName}`, role: "Parent" });
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function isSchoolUser(tenantId: string, userId: string) {
  const [tu, parent] = await Promise.all([
    prisma.tenantUser.findFirst({ where: { tenantId, userId }, select: { id: true } }),
    prisma.parent.findFirst({ where: { tenantId, userId }, select: { id: true } }),
  ]);
  return !!(tu || parent);
}

export async function getCurrentUserId() {
  const actor = await getActor();
  return actor.userId;
}

/** In-app message (stored in the app; the recipient reads it in their portal/inbox). */
export async function sendMessage(data: { conversationId?: string; recipientId?: string; content: string }) {
  const actor = await getActor();
  const content = (data.content ?? "").trim();
  if (!content) return { ok: false as const, error: "Message cannot be empty." };
  if (content.length > 5000) return { ok: false as const, error: "Message is too long (max 5000 characters)." };

  let conversationId: string | null = null;

  if (data.conversationId) {
    const conv = await prisma.conversation.findFirst({
      where: {
        id: data.conversationId,
        tenantId: actor.tenantId,
        OR: [{ participantOneId: actor.userId }, { participantTwoId: actor.userId }],
      },
      select: { id: true },
    });
    if (!conv) return { ok: false as const, error: "Conversation not found." };
    conversationId = conv.id;
  } else if (data.recipientId) {
    if (data.recipientId === actor.userId) return { ok: false as const, error: "You cannot message yourself." };
    if (!(await isSchoolUser(actor.tenantId, data.recipientId))) return { ok: false as const, error: "Recipient is not a user of this school." };

    let conv = await prisma.conversation.findFirst({
      where: {
        tenantId: actor.tenantId,
        OR: [
          { participantOneId: actor.userId, participantTwoId: data.recipientId },
          { participantOneId: data.recipientId, participantTwoId: actor.userId },
        ],
      },
      select: { id: true },
    });
    if (!conv) {
      conv = await prisma.conversation.create({
        data: {
          tenantId: actor.tenantId,
          ...stampCreate(actor),
          participantOneId: actor.userId,
          participantTwoId: data.recipientId,
        },
        select: { id: true },
      });
      await audit(actor, "CREATE", "Conversation", conv.id, { recipientId: data.recipientId });
    }
    conversationId = conv.id;
  }

  if (!conversationId) return { ok: false as const, error: "Choose a recipient." };

  const msg = await prisma.message.create({
    data: { conversationId, senderId: actor.userId, content },
    select: { id: true },
  });
  await prisma.conversation.updateMany({
    where: { id: conversationId, tenantId: actor.tenantId },
    data: { lastMessageAt: new Date(), ...stampUpdate(actor) },
  });
  await audit(actor, "CREATE", "Message", msg.id, { conversationId });

  revalidatePath(REVALIDATE_PATH);
  return { ok: true as const, conversationId };
}

/* ---------------- Broadcast (SMS / Email) ---------------- */

export async function getBroadcastOptions() {
  const actor = await getActor();
  const [classes, parents, templates, triggers, logCount] = await Promise.all([
    prisma.class.findMany({ where: { tenantId: actor.tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.parent.findMany({
      where: { tenantId: actor.tenantId },
      select: { id: true, firstName: true, lastName: true, phonePrimary: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
    prisma.messageTemplate.findMany({
      where: { tenantId: actor.tenantId, isActive: true },
      select: { id: true, name: true, channel: true, subject: true, body: true },
      orderBy: { name: "asc" },
    }),
    prisma.communicationTrigger.findMany({
      where: { tenantId: actor.tenantId },
      select: { id: true, event: true, channel: true, isActive: true, template: { select: { name: true } } },
      orderBy: { event: "asc" },
    }),
    prisma.communicationLog.count({ where: { tenantId: actor.tenantId } }),
  ]);
  return {
    classes,
    parents: parents.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`, phone: p.phonePrimary })),
    templates,
    triggers: triggers.map((t) => ({ id: t.id, event: t.event, channel: t.channel, isActive: t.isActive, template: t.template?.name ?? null })),
    logCount,
  };
}

/**
 * Records an SMS/email broadcast to a parent or to the parents of a class.
 * There is NO gateway: each recipient gets a CommunicationLog row marked FAILED with
 * "Not sent - no SMS/email gateway configured". Nothing leaves the system.
 */
export async function recordBroadcast(data: {
  target: "PARENT" | "CLASS_PARENTS";
  parentId?: string;
  classId?: string;
  channel: "SMS" | "EMAIL";
  subject?: string;
  body: string;
}) {
  const actor = await getActor();
  const body = (data.body ?? "").trim();
  if (!body) return { ok: false as const, error: "Message cannot be empty." };
  if (data.channel !== "SMS" && data.channel !== "EMAIL") return { ok: false as const, error: "Choose SMS or Email." };

  let parents: { id: string; userId: string; phonePrimary: string; user: { email: string } }[] = [];
  if (data.target === "PARENT") {
    if (!data.parentId) return { ok: false as const, error: "Choose a parent." };
    parents = await prisma.parent.findMany({
      where: { id: data.parentId, tenantId: actor.tenantId },
      select: { id: true, userId: true, phonePrimary: true, user: { select: { email: true } } },
    });
  } else {
    if (!data.classId) return { ok: false as const, error: "Choose a class." };
    const cls = await prisma.class.findFirst({ where: { id: data.classId, tenantId: actor.tenantId }, select: { id: true } });
    if (!cls) return { ok: false as const, error: "Class not found." };
    parents = await prisma.parent.findMany({
      where: {
        tenantId: actor.tenantId,
        students: { some: { tenantId: actor.tenantId, student: { status: "ACTIVE", enrollments: { some: { classId: cls.id, tenantId: actor.tenantId } } } } },
      },
      select: { id: true, userId: true, phonePrimary: true, user: { select: { email: true } } },
    });
  }
  if (parents.length === 0) return { ok: false as const, error: "No parents/guardians found for that selection." };

  const subject = data.channel === "EMAIL" ? (data.subject ?? "").trim() || null : null;
  await prisma.communicationLog.createMany({
    data: parents.map((p) => ({
      tenantId: actor.tenantId,
      ...stampCreate(actor),
      recipientUserId: p.userId,
      channel: data.channel,
      contactAddress: data.channel === "SMS" ? p.phonePrimary : p.user.email,
      subject,
      body,
      status: "FAILED" as const,
      providerError: NO_GATEWAY,
    })),
  });
  await audit(actor, "CREATE", "CommunicationLog", null, {
    target: data.target,
    parentId: data.parentId ?? null,
    classId: data.classId ?? null,
    channel: data.channel,
    recipients: parents.length,
    status: "NOT_SENT_NO_GATEWAY",
  });

  revalidatePath(REVALIDATE_PATH);
  return { ok: true as const, recorded: parents.length };
}
