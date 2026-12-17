"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { getActor, stampCreate, audit } from "@/lib/ownership";

async function requireAdminActor() {
  const session = await getSession();
  if (!session?.roleName || !/admin/i.test(session.roleName)) {
    throw new Error("Only school administrators can manage the AI knowledge base.");
  }
  return getActor();
}

export async function addKnowledgeDocument(data: { title: string; category: string; content: string }) {
  try {
    const actor = await requireAdminActor();
    const title = (data.title || "").trim();
    const content = (data.content || "").trim();
    const category = (data.category || "General").trim();
    if (!title) return { success: false, message: "Title is required." };
    if (!content) return { success: false, message: "Content is required." };
    const row = await prisma.aIKnowledgeBase.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), title, category, content },
    });
    await audit(actor, "CREATE", "AIKnowledgeBase", row.id, { title, category });
    revalidatePath("/dashboard/administration/ai-settings");
    return { success: true, message: "Document added to the knowledge base." };
  } catch (e: any) {
    return { success: false, message: e?.message || "Could not add the document." };
  }
}

export async function deleteKnowledgeDocument(id: string) {
  try {
    const actor = await requireAdminActor();
    const row = await prisma.aIKnowledgeBase.findFirst({ where: { id, tenantId: actor.tenantId }, select: { title: true } });
    if (!row) return { success: false, message: "Document not found." };
    await prisma.aIKnowledgeBase.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "AIKnowledgeBase", id, { title: row.title });
    revalidatePath("/dashboard/administration/ai-settings");
    return { success: true, message: "Document deleted." };
  } catch (e: any) {
    return { success: false, message: e?.message || "Could not delete the document." };
  }
}
