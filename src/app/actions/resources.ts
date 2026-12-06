"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";

type Result = { success: boolean; error?: string; id?: string };
type Kind = "MATERIAL" | "VIDEO" | "PAST_PAPER" | "ELEARNING";

const BASE = "/dashboard/academics/resources";
const KIND_PATH: Record<Kind, string> = {
  MATERIAL: `${BASE}/materials`,
  VIDEO: `${BASE}/videos`,
  PAST_PAPER: `${BASE}/past-papers`,
  ELEARNING: `${BASE}/elearning`,
};
const KIND_LABEL: Record<Kind, string> = { MATERIAL: "Study material", VIDEO: "Video", PAST_PAPER: "Past paper", ELEARNING: "E-learning module" };
const FORMATS: Record<Kind, string[]> = {
  MATERIAL: ["PDF", "Document", "Slides", "Worksheet", "Link"],
  VIDEO: ["YouTube", "Google Drive", "Vimeo", "Other link"],
  PAST_PAPER: ["PDF", "Document", "Link"],
  ELEARNING: ["Interactive", "Quiz", "Course", "Simulation"],
};
const PAPER_TYPES = ["End Term", "Mid Term", "Opener", "Mock", "CAT", "KPSEA", "KJSEA", "KCSE", "Other"];
const isKind = (k: string): k is Kind => k in KIND_PATH;
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function getResourcesData(kind: string) {
  const tenantId = await requireTenantId();
  if (!isKind(kind)) throw new Error("Unknown resource kind");
  const [items, subjects, classes] = await Promise.all([
    prisma.learningResource.findMany({
      where: { tenantId, kind },
      orderBy: { createdAt: "desc" },
      include: { subject: { select: { name: true } }, class: { select: { name: true } } },
    }),
    prisma.subject.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.class.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const creators = Array.from(new Set(items.map((i) => i.createdById).filter(Boolean))) as string[];
  const [users, staff] = creators.length
    ? await Promise.all([
        prisma.user.findMany({ where: { id: { in: creators } }, select: { id: true, email: true } }),
        prisma.staff.findMany({ where: { tenantId, userId: { in: creators } }, select: { userId: true, firstName: true, lastName: true } }),
      ])
    : [[], []];
  const userName = new Map<string, string>(users.map((u) => [u.id, u.email]));
  staff.forEach((st) => st.userId && userName.set(st.userId, `${st.firstName} ${st.lastName}`));
  return {
    kind,
    items: items.map((r) => ({
      id: r.id, title: r.title, description: r.description || "", url: r.url || "", format: r.format || "",
      subjectId: r.subjectId, subject: r.subject?.name || "", classId: r.classId, className: r.class?.name || "",
      durationMinutes: r.durationMinutes, year: r.year, paperType: r.paperType || "", status: r.status, views: r.views,
      addedBy: r.createdById ? userName.get(r.createdById) || "" : "", createdAt: day(r.createdAt),
    })),
    subjects,
    classes,
    formats: FORMATS[kind],
    paperTypes: PAPER_TYPES,
  };
}

type ResourceInput = {
  title: string; description?: string; url?: string; format?: string; subjectId?: string | null; classId?: string | null;
  durationMinutes?: number | string | null; year?: number | string | null; paperType?: string; status?: string;
};

export async function saveResource(id: string | null, kind: string, input: ResourceInput): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    if (!isKind(kind)) return { success: false, error: "Unknown resource type." };
    const title = text(input.title, 200);
    if (!title) return { success: false, error: "Enter a title." };
    const url = text(input.url, 1000);
    if (url && !/^https?:\/\/\S+\.\S+/i.test(url)) return { success: false, error: "The link must start with http:// or https://." };
    if (!url && kind !== "MATERIAL") return { success: false, error: `Add the link where learners can open this ${KIND_LABEL[kind].toLowerCase()}.` };
    const description = text(input.description, 4000) || null;
    if (!url && !description) return { success: false, error: "Add a link or write the notes in the description." };
    const format = input.format && FORMATS[kind].includes(input.format) ? input.format : null;
    let durationMinutes: number | null = null;
    if (kind === "VIDEO" && input.durationMinutes !== null && input.durationMinutes !== undefined && String(input.durationMinutes).trim() !== "") {
      durationMinutes = Number(input.durationMinutes);
      if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) return { success: false, error: "Duration must be a whole number of minutes (1-600)." };
    }
    let year: number | null = null;
    if (kind === "PAST_PAPER") {
      year = Number(input.year);
      const max = new Date().getFullYear();
      if (!Number.isInteger(year) || year < 1990 || year > max) return { success: false, error: `Enter the paper's year (1990-${max}).` };
    }
    const paperType = kind === "PAST_PAPER" && input.paperType && PAPER_TYPES.includes(input.paperType) ? input.paperType : null;
    const [subject, cls] = await Promise.all([
      input.subjectId ? prisma.subject.findFirst({ where: { id: input.subjectId, tenantId }, select: { id: true } }) : Promise.resolve(null),
      input.classId ? prisma.class.findFirst({ where: { id: input.classId, tenantId }, select: { id: true } }) : Promise.resolve(null),
    ]);
    if (input.subjectId && !subject) return { success: false, error: "That subject no longer exists." };
    if (input.classId && !cls) return { success: false, error: "That class no longer exists." };
    if (kind === "PAST_PAPER" && !subject) return { success: false, error: "Choose the subject for this paper." };
    const data = {
      title, description, url: url || null, format, durationMinutes, year, paperType,
      subjectId: subject?.id || null, classId: cls?.id || null,
      status: input.status === "DRAFT" ? "DRAFT" : "PUBLISHED",
    };
    if (id) {
      const res = await prisma.learningResource.updateMany({ where: { id, tenantId, kind }, data });
      if (res.count === 0) return { success: false, error: "Resource not found." };
    } else {
      const session = await getSession();
      const r = await prisma.learningResource.create({ data: { tenantId, kind, ...data, createdById: session?.userId || null } });
      id = r.id;
    }
    revalidatePath(KIND_PATH[kind]);
    revalidatePath(BASE);
    return { success: true, id };
  } catch (error) {
    console.error("saveResource error:", error);
    return { success: false, error: "Failed to save the resource." };
  }
}

export async function deleteResource(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const r = await prisma.learningResource.findFirst({ where: { id, tenantId }, select: { kind: true } });
    if (!r) return { success: false, error: "Resource not found." };
    await prisma.learningResource.delete({ where: { id } });
    if (isKind(r.kind)) revalidatePath(KIND_PATH[r.kind]);
    revalidatePath(BASE);
    return { success: true };
  } catch (error) {
    console.error("deleteResource error:", error);
    return { success: false, error: "Failed to delete the resource." };
  }
}

/** Counts an open; the client opens the link itself so pop-up blockers don't interfere. */
export async function recordResourceView(id: string): Promise<Result> {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.learningResource.updateMany({ where: { id, tenantId }, data: { views: { increment: 1 } } });
    return res.count ? { success: true } : { success: false, error: "Resource not found." };
  } catch (error) {
    console.error("recordResourceView error:", error);
    return { success: false, error: "Failed to record the view." };
  }
}

// ─── Library (read-only view of the Operations catalogue) ───────────────────

export async function getLibraryCatalogue() {
  const tenantId = await requireTenantId();
  const books = await prisma.libraryBook.findMany({
    where: { tenantId },
    orderBy: { title: "asc" },
    include: { circulations: { where: { status: { in: ["ISSUED", "OVERDUE"] } }, select: { id: true } } },
  });
  return books.map((b) => ({
    id: b.id, title: b.title, author: b.author, isbn: b.isbn || "", category: b.category || "Uncategorised",
    copies: b.copies, onLoan: b.circulations.length, available: Math.max(0, b.copies - b.circulations.length), status: b.status,
  }));
}

// ─── Header stats + overview ────────────────────────────────────────────────

export async function getResourcesStats() {
  const tenantId = await requireTenantId();
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const [total, views, minutes, recent] = await Promise.all([
    prisma.learningResource.count({ where: { tenantId, status: "PUBLISHED" } }),
    prisma.learningResource.aggregate({ where: { tenantId }, _sum: { views: true } }),
    prisma.learningResource.aggregate({ where: { tenantId, kind: "VIDEO", status: "PUBLISHED" }, _sum: { durationMinutes: true } }),
    prisma.learningResource.count({ where: { tenantId, createdAt: { gte: weekAgo } } }),
  ]);
  return {
    totalMaterials: total,
    totalViews: views._sum.views || 0,
    videoHours: Math.round(((minutes._sum.durationMinutes || 0) / 60) * 10) / 10,
    newAdditions: recent,
  };
}

export async function getResourcesOverview() {
  const tenantId = await requireTenantId();
  const [byKind, recent, popular, books, loans] = await Promise.all([
    prisma.learningResource.groupBy({ by: ["kind"], where: { tenantId, status: "PUBLISHED" }, _count: { _all: true } }),
    prisma.learningResource.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 6, include: { subject: { select: { name: true } }, class: { select: { name: true } } } }),
    prisma.learningResource.findMany({ where: { tenantId, views: { gt: 0 } }, orderBy: { views: "desc" }, take: 5, include: { subject: { select: { name: true } } } }),
    prisma.libraryBook.aggregate({ where: { tenantId }, _sum: { copies: true }, _count: { _all: true } }),
    prisma.libraryCirculation.count({ where: { tenantId, status: { in: ["ISSUED", "OVERDUE"] } } }),
  ]);
  const count = (k: Kind) => byKind.find((b) => b.kind === k)?._count._all || 0;
  return {
    counts: { MATERIAL: count("MATERIAL"), VIDEO: count("VIDEO"), PAST_PAPER: count("PAST_PAPER"), ELEARNING: count("ELEARNING") },
    recent: recent.map((r) => ({ id: r.id, kind: r.kind, label: isKind(r.kind) ? KIND_LABEL[r.kind] : r.kind, title: r.title, context: [r.subject?.name, r.class?.name].filter(Boolean).join(" · "), createdAt: day(r.createdAt), status: r.status })),
    popular: popular.map((r) => ({ id: r.id, title: r.title, label: isKind(r.kind) ? KIND_LABEL[r.kind] : r.kind, subject: r.subject?.name || "", views: r.views })),
    library: { titles: books._count._all, copies: books._sum.copies || 0, onLoan: loans },
  };
}

/** Every academic resource as CSV rows for the header's Export button. */
export async function exportResourceCatalogue() {
  const tenantId = await requireTenantId();
  const items = await prisma.learningResource.findMany({
    where: { tenantId },
    orderBy: [{ kind: "asc" }, { title: "asc" }],
    include: { subject: { select: { name: true } }, class: { select: { name: true } } },
  });
  return items.map((r) => ({
    type: isKind(r.kind) ? KIND_LABEL[r.kind] : r.kind, title: r.title, subject: r.subject?.name || "", className: r.class?.name || "",
    format: r.format || "", url: r.url || "", status: r.status === "DRAFT" ? "Draft" : "Published", views: r.views, createdAt: day(r.createdAt),
  }));
}
