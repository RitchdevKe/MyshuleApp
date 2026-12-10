"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, audit } from "@/lib/ownership";
import { text, errMsg } from "../_lib/server";

export type DigitalResult<T = undefined> = { success: true; data: T } | { success: false; error: string };
const FORMATS = ["PDF (E-Book)", "PDF (Document)", "MP3 (Audiobook)", "MP4 (Video)", "Web link"];

const select = { id: true, title: true, author: true, type: true, size: true, status: true, downloads: true, url: true, createdAt: true } as const;

export async function getDigitalResources() {
  const tenantId = await requireTenantId();
  return prisma.digitalResource.findMany({ where: { tenantId }, select, orderBy: { createdAt: "desc" } });
}
type Row = Awaited<ReturnType<typeof getDigitalResources>>[number];

export async function createDigitalResource(data: { title: string; author?: string; type: string; size?: string; url?: string }): Promise<DigitalResult<Row>> {
  try {
    const title = text(data?.title, 200);
    if (!title) return { success: false, error: "Title is required." };
    const type = FORMATS.includes(String(data?.type)) ? String(data.type) : "";
    if (!type) return { success: false, error: "Select a format." };
    const url = text(data?.url, 1000);
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      return { success: false, error: "Enter the resource link (http:// or https://)." };
    }
    const actor = await getActor();
    const row = await prisma.digitalResource.create({
      data: {
        tenantId: actor.tenantId,
        ...stampCreate(actor),
        title,
        author: text(data?.author, 120) || null,
        type,
        size: text(data?.size, 20) || null,
        url,
        status: "Active",
        uploadedBy: actor.name,
      },
      select,
    });
    await audit(actor, "CREATE", "DigitalResource", row.id, { title, type });
    return { success: true, data: row };
  } catch (e) {
    return { success: false, error: errMsg(e) };
  }
}

export async function deleteDigitalResource(id: string): Promise<DigitalResult> {
  try {
    const actor = await getActor();
    const row = await prisma.digitalResource.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { title: true } });
    if (!row) return { success: false, error: "Resource not found." };
    await prisma.digitalResource.deleteMany({ where: { id: String(id), tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "DigitalResource", String(id), { title: row.title });
    return { success: true, data: undefined };
  } catch (e) {
    return { success: false, error: errMsg(e, "Could not delete the resource.") };
  }
}

/** Counts an open of the resource (no ownership stamp: reading is not an edit). */
export async function downloadDigitalResource(id: string): Promise<DigitalResult<{ url: string | null }>> {
  try {
    const tenantId = await requireTenantId();
    const row = await prisma.digitalResource.findFirst({ where: { id: String(id), tenantId }, select: { url: true } });
    if (!row) return { success: false, error: "Resource not found." };
    await prisma.digitalResource.updateMany({ where: { id: String(id), tenantId }, data: { downloads: { increment: 1 } } });
    return { success: true, data: { url: row.url } };
  } catch (e) {
    return { success: false, error: errMsg(e, "Could not open the resource.") };
  }
}
