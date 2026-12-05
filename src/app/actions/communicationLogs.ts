"use server";

import prisma from "@/lib/prisma";
import { CommunicationChannel, MessageChannel } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

const PAGE = "/dashboard/registration/parents/communication";
const PLACEHOLDER_EMAIL = "@no-email.myshule.local";
const realEmail = (e?: string | null) => (e && !e.endsWith(PLACEHOLDER_EMAIL) ? e : null);

export async function getCommunicationLogs() {
  const tenantId = await requireTenantId();
  return prisma.communicationLog.findMany({
    where: { tenantId },
    orderBy: { sentAt: "desc" },
    take: 500,
    include: {
      recipientUser: {
        select: {
          email: true,
          phoneNumber: true,
          parents: { where: { tenantId }, select: { firstName: true, lastName: true } },
          students: { where: { tenantId }, select: { firstName: true, lastName: true } },
          staff: { where: { tenantId }, select: { firstName: true, lastName: true } },
        },
      },
    },
  });
}

export async function getMessageTemplates() {
  const tenantId = await requireTenantId();
  return prisma.messageTemplate.findMany({ where: { tenantId }, orderBy: { updatedAt: "desc" } });
}

type TemplateInput = { name: string; channel: string; subject?: string; body: string; isActive?: boolean };

function cleanTemplate(data: TemplateInput) {
  const name = String(data.name || "").trim();
  const body = String(data.body || "").trim();
  if (!name) return { error: "Give the template a name." };
  if (!["EMAIL", "SMS", "BOTH"].includes(data.channel)) return { error: "Choose Email or SMS for the template." };
  if (!body) return { error: "Write the template message." };
  if (data.channel !== "EMAIL" && body.length > 640) return { error: "SMS templates must be 640 characters or fewer (4 SMS)." };
  return {
    data: {
      name,
      channel: data.channel as MessageChannel,
      subject: data.channel === "SMS" ? null : String(data.subject || "").trim() || null,
      body,
      isActive: data.isActive ?? true,
    },
  };
}

export async function createMessageTemplate(input: TemplateInput) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanTemplate(input);
    if ("error" in v) return { success: false, error: v.error };
    const dupe = await prisma.messageTemplate.findFirst({ where: { tenantId, name: { equals: v.data!.name, mode: "insensitive" } }, select: { id: true } });
    if (dupe) return { success: false, error: "A template with that name already exists." };
    const template = await prisma.messageTemplate.create({ data: { ...v.data!, tenantId } });
    revalidatePath(PAGE);
    return { success: true, data: template };
  } catch (error) {
    console.error("createMessageTemplate error:", error);
    return { success: false, error: "Failed to create the template." };
  }
}

export async function updateMessageTemplate(id: string, input: TemplateInput) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanTemplate(input);
    if ("error" in v) return { success: false, error: v.error };
    const existing = await prisma.messageTemplate.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!existing) return { success: false, error: "Template not found." };
    const dupe = await prisma.messageTemplate.findFirst({ where: { tenantId, id: { not: id }, name: { equals: v.data!.name, mode: "insensitive" } }, select: { id: true } });
    if (dupe) return { success: false, error: "A template with that name already exists." };
    const template = await prisma.messageTemplate.update({ where: { id }, data: v.data! });
    revalidatePath(PAGE);
    return { success: true, data: template };
  } catch (error) {
    console.error("updateMessageTemplate error:", error);
    return { success: false, error: "Failed to update the template." };
  }
}

export async function deleteMessageTemplate(id: string) {
  try {
    const tenantId = await requireTenantId();
    const existing = await prisma.messageTemplate.findFirst({ where: { id, tenantId }, select: { id: true, _count: { select: { triggers: true } } } });
    if (!existing) return { success: false, error: "Template not found." };
    if (existing._count.triggers > 0) return { success: false, error: "This template is used by an automatic message trigger. Remove the trigger first." };
    await prisma.messageTemplate.delete({ where: { id } });
    revalidatePath(PAGE);
    return { success: true };
  } catch (error) {
    console.error("deleteMessageTemplate error:", error);
    return { success: false, error: "Failed to delete the template." };
  }
}

export async function getRecipients() {
  const tenantId = await requireTenantId();
  const [parents, admissions] = await Promise.all([
    prisma.parent.findMany({
      where: { tenantId },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, userId: true, firstName: true, lastName: true, phonePrimary: true, user: { select: { email: true } } },
    }),
    prisma.admissionApplication.findMany({
      where: { tenantId, stage: { notIn: ["ADMITTED", "REJECTED"] } },
      orderBy: { parentName: "asc" },
      select: { id: true, parentName: true, parentPhone: true, parentEmail: true, studentName: true },
    }),
  ]);
  return {
    parents: parents.map(p => ({
      id: p.id, userId: p.userId, name: `${p.firstName} ${p.lastName}`.trim(),
      phone: p.phonePrimary, email: realEmail(p.user?.email), type: "Parent",
    })),
    admissions: admissions.map(a => ({
      id: a.id, userId: null, name: a.parentName, phone: a.parentPhone,
      email: a.parentEmail || null, type: `Applicant: ${a.studentName}`,
    })),
  };
}

/** Which channels can actually deliver. No SMS/email gateway code exists yet, so none can. */
async function deliverableChannels(_tenantId: string): Promise<CommunicationChannel[]> {
  return [];
}

export async function sendCommunication(data: { recipientId: string; channel: CommunicationChannel; subject?: string; body: string }) {
  try {
    const tenantId = await requireTenantId();
    const body = String(data.body || "").trim();
    if (!body) return { success: false, error: "Write a message." };
    if (!["SMS", "EMAIL"].includes(data.channel)) return { success: false, error: "Choose SMS or Email." };

    // Resolve the recipient on the server so only this school's contacts can be messaged.
    const parent = await prisma.parent.findFirst({ where: { id: data.recipientId, tenantId }, select: { userId: true, phonePrimary: true, user: { select: { email: true } } } });
    const applicant = parent ? null : await prisma.admissionApplication.findFirst({ where: { id: data.recipientId, tenantId }, select: { parentPhone: true, parentEmail: true } });
    if (!parent && !applicant) return { success: false, error: "Select a recipient." };
    const address = data.channel === "EMAIL"
      ? (parent ? realEmail(parent.user?.email) : applicant!.parentEmail)
      : (parent ? parent.phonePrimary : applicant!.parentPhone);
    if (!address) return { success: false, error: `This recipient has no ${data.channel === "EMAIL" ? "email address" : "phone number"} on file.` };

    const channels = await deliverableChannels(tenantId);
    if (!channels.includes(data.channel)) {
      return {
        success: false,
        error: `Messages can't be sent yet: no ${data.channel === "EMAIL" ? "email" : "SMS"} gateway is connected to MY SHULE. Nothing was sent.`,
      };
    }
    // Delivery will be added with the gateway integration.
    return { success: false, error: "Sending is not available yet." };
  } catch (error) {
    console.error("sendCommunication error:", error);
    return { success: false, error: "Failed to send the message." };
  }
}
