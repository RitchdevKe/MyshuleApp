"use server";

import prisma from "@/lib/prisma";
import { Prisma, MessageChannel } from "@prisma/client";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

// No revalidatePath: the client keeps its own state from the returned rows.

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const CHANNELS: MessageChannel[] = ["EMAIL", "SMS", "BOTH"];

export type CommunicationAnalytics = {
  from: string | null;
  to: string | null;
  logs: { total: number; byChannel: Record<string, number>; byStatus: Record<string, number> };
  smsTotal: number;
  smsDelivered: number;
  messages: number;
  conversations: number;
  announcements: number;
  engagement: { campaigns: number; activeCampaigns: number; events: number; surveys: number; surveyResponses: number };
};

function range(from?: string | null, to?: string | null) {
  const r: { gte?: Date; lte?: Date } = {};
  if (from) { const d = new Date(from); if (!isNaN(d.getTime())) r.gte = d; }
  if (to) { const d = new Date(to); if (!isNaN(d.getTime())) { d.setHours(23, 59, 59, 999); r.lte = d; } }
  return Object.keys(r).length ? r : undefined;
}

// ---- Analytics (all figures counted from this school's rows) ----

export async function getAnalytics(from?: string | null, to?: string | null): Promise<CommunicationAnalytics> {
  const tenantId = await requireTenantId();
  const when = range(from, to);
  const [byChannelStatus, messages, conversations, announcements, campaigns, activeCampaigns, events, surveys] = await Promise.all([
    prisma.communicationLog.groupBy({ by: ["channel", "status"], where: { tenantId, ...(when ? { sentAt: when } : {}) }, _count: { _all: true } }),
    prisma.message.count({ where: { conversation: { tenantId }, ...(when ? { createdAt: when } : {}) } }),
    prisma.conversation.count({ where: { tenantId, ...(when ? { createdAt: when } : {}) } }),
    prisma.announcement.count({ where: { tenantId, ...(when ? { publishDate: when } : {}) } }),
    prisma.engagementCampaign.count({ where: { tenantId, ...(when ? { createdAt: when } : {}) } }),
    prisma.engagementCampaign.count({ where: { tenantId, status: "Active", ...(when ? { createdAt: when } : {}) } }),
    prisma.engagementEvent.count({ where: { tenantId, ...(when ? { date: when } : {}) } }),
    prisma.engagementSurvey.aggregate({ where: { tenantId, ...(when ? { createdAt: when } : {}) }, _count: { _all: true }, _sum: { responses: true } }),
  ]);
  const byChannel: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  let total = 0, smsTotal = 0, smsDelivered = 0;
  for (const g of byChannelStatus) {
    const n = g._count._all;
    total += n;
    byChannel[g.channel] = (byChannel[g.channel] ?? 0) + n;
    byStatus[g.status] = (byStatus[g.status] ?? 0) + n;
    if (g.channel === "SMS") { smsTotal += n; if (g.status === "DELIVERED") smsDelivered += n; }
  }
  return {
    from: from || null,
    to: to || null,
    logs: { total, byChannel, byStatus },
    smsTotal,
    smsDelivered,
    messages,
    conversations,
    announcements,
    engagement: { campaigns, activeCampaigns, events, surveys: surveys._count._all, surveyResponses: surveys._sum.responses ?? 0 },
  };
}

// ---- Message Templates ----

export async function getMessageTemplates() {
  const tenantId = await requireTenantId();
  return prisma.messageTemplate.findMany({ where: { tenantId }, orderBy: { updatedAt: "desc" } });
}

function parseTemplate(input: { name?: string; channel?: string; subject?: string; body?: string; isActive?: boolean }) {
  const name = (input.name ?? "").trim();
  const body = (input.body ?? "").trim();
  const subject = (input.subject ?? "").trim();
  const channel = input.channel as MessageChannel;
  const errors: Record<string, string> = {};
  if (!name) errors.name = "Name is required.";
  else if (name.length > 120) errors.name = "Name must be 120 characters or fewer.";
  if (!CHANNELS.includes(channel)) errors.channel = "Choose a channel.";
  if (!body) errors.body = "Message body is required.";
  if ((channel === "EMAIL" || channel === "BOTH") && !subject) errors.subject = "Subject is required for email templates.";
  return { errors, fields: { name, channel, subject: subject || null, body, isActive: input.isActive !== false } };
}

export async function createMessageTemplate(input: { name: string; channel: string; subject?: string; body: string; isActive?: boolean }): Promise<ActionResult<Awaited<ReturnType<typeof prisma.messageTemplate.create>>>> {
  const { errors, fields } = parseTemplate(input);
  if (Object.keys(errors).length) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: errors };
  try {
    const actor = await getActor();
    const dup = await prisma.messageTemplate.findFirst({ where: { tenantId: actor.tenantId, name: { equals: fields.name, mode: "insensitive" } }, select: { id: true } });
    if (dup) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: { name: "A template with this name already exists." } };
    const row = await prisma.messageTemplate.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "MessageTemplate", row.id, { name: row.name, channel: row.channel });
    return { ok: true, data: row };
  } catch (error) {
    console.error("createMessageTemplate failed", error);
    return { ok: false, error: "Could not save the template. Please try again." };
  }
}

export async function updateMessageTemplate(id: string, input: { name: string; channel: string; subject?: string; body: string; isActive?: boolean }): Promise<ActionResult<Awaited<ReturnType<typeof prisma.messageTemplate.create>>>> {
  const { errors, fields } = parseTemplate(input);
  if (Object.keys(errors).length) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: errors };
  try {
    const actor = await getActor();
    const dup = await prisma.messageTemplate.findFirst({ where: { tenantId: actor.tenantId, id: { not: id }, name: { equals: fields.name, mode: "insensitive" } }, select: { id: true } });
    if (dup) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: { name: "A template with this name already exists." } };
    const res = await prisma.messageTemplate.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) return { ok: false, error: "Template not found." };
    await audit(actor, "UPDATE", "MessageTemplate", id, { name: fields.name, isActive: fields.isActive });
    const row = await prisma.messageTemplate.findFirst({ where: { id, tenantId: actor.tenantId } });
    return { ok: true, data: row! };
  } catch (error) {
    console.error("updateMessageTemplate failed", error);
    return { ok: false, error: "Could not save the template. Please try again." };
  }
}

export async function deleteMessageTemplate(id: string): Promise<ActionResult<string>> {
  try {
    const actor = await getActor();
    const row = await prisma.messageTemplate.findFirst({ where: { id, tenantId: actor.tenantId }, select: { name: true, _count: { select: { triggers: true } } } });
    if (!row) return { ok: false, error: "Template not found." };
    if (row._count.triggers > 0) return { ok: false, error: `This template is used by ${row._count.triggers} workflow(s). Remove it from those workflows or mark it inactive instead.` };
    await prisma.messageTemplate.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "MessageTemplate", id, { name: row.name });
    return { ok: true, data: id };
  } catch (error) {
    console.error("deleteMessageTemplate failed", error);
    return { ok: false, error: "Could not delete the template. Please try again." };
  }
}

// ---- Communication Triggers ----

const triggerInclude = { template: true } as const;
type TriggerRow = Prisma.CommunicationTriggerGetPayload<{ include: typeof triggerInclude }>;

export async function getCommunicationTriggers() {
  const tenantId = await requireTenantId();
  return prisma.communicationTrigger.findMany({ where: { tenantId }, include: triggerInclude, orderBy: { event: "asc" } });
}

async function parseTrigger(tenantId: string, input: { event?: string; channel?: string; templateId?: string | null; isActive?: boolean }) {
  const event = (input.event ?? "").trim();
  const channel = input.channel as MessageChannel;
  const templateId = input.templateId || null;
  const errors: Record<string, string> = {};
  if (!event) errors.event = "Event is required.";
  if (!CHANNELS.includes(channel)) errors.channel = "Choose a channel.";
  if (templateId) {
    const t = await prisma.messageTemplate.findFirst({ where: { id: templateId, tenantId }, select: { id: true } });
    if (!t) errors.templateId = "Choose one of this school's templates.";
  }
  return { errors, fields: { event, channel, templateId, isActive: input.isActive !== false } };
}

function isUniqueError(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

export async function createCommunicationTrigger(input: { event: string; channel: string; templateId?: string | null; isActive?: boolean }): Promise<ActionResult<TriggerRow>> {
  try {
    const actor = await getActor();
    const { errors, fields } = await parseTrigger(actor.tenantId, input);
    if (Object.keys(errors).length) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: errors };
    const row = await prisma.communicationTrigger.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields }, include: triggerInclude });
    await audit(actor, "CREATE", "CommunicationTrigger", row.id, { event: row.event, channel: row.channel });
    return { ok: true, data: row };
  } catch (error) {
    if (isUniqueError(error)) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: { event: "A workflow for this event and channel already exists." } };
    console.error("createCommunicationTrigger failed", error);
    return { ok: false, error: "Could not save the workflow. Please try again." };
  }
}

export async function updateCommunicationTrigger(id: string, input: { event: string; channel: string; templateId?: string | null; isActive?: boolean }): Promise<ActionResult<TriggerRow>> {
  try {
    const actor = await getActor();
    const { errors, fields } = await parseTrigger(actor.tenantId, input);
    if (Object.keys(errors).length) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: errors };
    const res = await prisma.communicationTrigger.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) return { ok: false, error: "Workflow not found." };
    await audit(actor, "UPDATE", "CommunicationTrigger", id, { event: fields.event, isActive: fields.isActive });
    const row = await prisma.communicationTrigger.findFirst({ where: { id, tenantId: actor.tenantId }, include: triggerInclude });
    return { ok: true, data: row! };
  } catch (error) {
    if (isUniqueError(error)) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: { event: "A workflow for this event and channel already exists." } };
    console.error("updateCommunicationTrigger failed", error);
    return { ok: false, error: "Could not save the workflow. Please try again." };
  }
}

export async function deleteCommunicationTrigger(id: string): Promise<ActionResult<string>> {
  try {
    const actor = await getActor();
    const row = await prisma.communicationTrigger.findFirst({ where: { id, tenantId: actor.tenantId }, select: { event: true } });
    const res = await prisma.communicationTrigger.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (res.count === 0) return { ok: false, error: "Workflow not found." };
    await audit(actor, "DELETE", "CommunicationTrigger", id, { event: row?.event ?? null });
    return { ok: true, data: id };
  } catch (error) {
    console.error("deleteCommunicationTrigger failed", error);
    return { ok: false, error: "Could not delete the workflow. Please try again." };
  }
}
