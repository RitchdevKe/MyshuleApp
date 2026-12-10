"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, audit } from "@/lib/ownership";

const REVALIDATE_PATH = "/dashboard/communication/announcements";
// Must match the TargetAudience enum. A class can narrow PARENTS / STUDENTS to one class.
const AUDIENCES = ["ALL", "STAFF", "PARENTS", "STUDENTS"] as const;
type Audience = (typeof AUDIENCES)[number];

export type AnnouncementInput = {
  title: string;
  content: string;
  targetAudience: Audience;
  targetClassId?: string;
  publishDate?: string; // yyyy-mm-dd; future date = scheduled
  expiryDate?: string; // yyyy-mm-dd
};

export async function getAnnouncements() {
  const actor = await getActor();
  const announcements = await prisma.announcement.findMany({
    where: { tenantId: actor.tenantId },
    include: {
      createdBy: {
        select: {
          email: true,
          staff: { where: { tenantId: actor.tenantId }, select: { firstName: true, lastName: true } },
        },
      },
      targetClass: { select: { name: true } },
    },
    orderBy: { publishDate: "desc" },
  });

  const now = new Date();
  return announcements.map((a) => {
    const s = a.createdBy.staff[0];
    const status = a.expiryDate && a.expiryDate < now ? "Expired" : a.publishDate > now ? "Scheduled" : "Published";
    return {
      id: a.id,
      title: a.title,
      content: a.content,
      audience: a.targetAudience,
      targetClassId: a.targetClassId,
      targetClassName: a.targetClass?.name || null,
      date: a.publishDate.toISOString(),
      expiryDate: a.expiryDate?.toISOString() || null,
      status,
      author: s ? `${s.firstName} ${s.lastName}` : a.createdBy.email,
    };
  });
}

export async function getClassesForDropdown() {
  const actor = await getActor();
  return prisma.class.findMany({
    where: { tenantId: actor.tenantId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

async function validate(tenantId: string, data: AnnouncementInput) {
  const title = (data.title ?? "").trim();
  const content = (data.content ?? "").trim();
  if (!title) return { error: "Title is required." };
  if (title.length > 200) return { error: "Title is too long (max 200 characters)." };
  if (!content) return { error: "Content is required." };
  if (!AUDIENCES.includes(data.targetAudience)) return { error: "Choose an audience." };
  let targetClassId: string | null = null;
  if (data.targetClassId && (data.targetAudience === "PARENTS" || data.targetAudience === "STUDENTS")) {
    const cls = await prisma.class.findFirst({ where: { id: data.targetClassId, tenantId }, select: { id: true } });
    if (!cls) return { error: "Class not found." };
    targetClassId = cls.id;
  }
  const publishDate = data.publishDate ? new Date(data.publishDate) : undefined;
  const expiryDate = data.expiryDate ? new Date(data.expiryDate) : null;
  if (publishDate && isNaN(publishDate.getTime())) return { error: "Invalid publish date." };
  if (expiryDate && isNaN(expiryDate.getTime())) return { error: "Invalid expiry date." };
  if (expiryDate && expiryDate <= (publishDate ?? new Date())) return { error: "Expiry date must be after the publish date." };
  return { fields: { title, content, targetAudience: data.targetAudience, targetClassId, publishDate, expiryDate } };
}

export async function createAnnouncement(data: AnnouncementInput) {
  const actor = await getActor();
  const v = await validate(actor.tenantId, data);
  if (!v.fields) return { ok: false as const, error: v.error };
  const row = await prisma.announcement.create({
    data: { tenantId: actor.tenantId, createdById: actor.userId, ...v.fields, publishDate: v.fields.publishDate ?? new Date() },
    select: { id: true },
  });
  await audit(actor, "CREATE", "Announcement", row.id, { title: v.fields.title, audience: v.fields.targetAudience });
  revalidatePath(REVALIDATE_PATH);
  return { ok: true as const, id: row.id };
}

export async function updateAnnouncement(id: string, data: AnnouncementInput) {
  const actor = await getActor();
  const v = await validate(actor.tenantId, data);
  if (!v.fields) return { ok: false as const, error: v.error };
  const { publishDate, ...rest } = v.fields;
  const res = await prisma.announcement.updateMany({
    where: { id, tenantId: actor.tenantId },
    data: { ...rest, ...(publishDate ? { publishDate } : {}) },
  });
  if (res.count === 0) return { ok: false as const, error: "Announcement not found." };
  await audit(actor, "UPDATE", "Announcement", id, { title: rest.title, audience: rest.targetAudience });
  revalidatePath(REVALIDATE_PATH);
  return { ok: true as const };
}

export async function deleteAnnouncement(id: string) {
  const actor = await getActor();
  const res = await prisma.announcement.deleteMany({ where: { id, tenantId: actor.tenantId } });
  if (res.count === 0) return { ok: false as const, error: "Announcement not found." };
  await audit(actor, "DELETE", "Announcement", id);
  revalidatePath(REVALIDATE_PATH);
  return { ok: true as const };
}
