"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

type Input = { name: string; startDate: string; endDate: string };
type Result = { success: true; id?: string } | { success: false; error: string; field?: string };

const PATH = "/dashboard/finance/accounting/financial-year";

function parse(d: Input): { name: string; start: Date; end: Date } | Result {
  const name = String(d.name ?? "").trim();
  if (!name) return { success: false, field: "name", error: "Year name is required." };
  if (name.length > 60) return { success: false, field: "name", error: "Year name is too long (max 60)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.startDate ?? "")) return { success: false, field: "startDate", error: "Start date is required." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.endDate ?? "")) return { success: false, field: "endDate", error: "End date is required." };
  const [sy, sm, sd] = d.startDate.split("-").map(Number);
  const [ey, em, ed] = d.endDate.split("-").map(Number);
  const start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
  const end = new Date(ey, em - 1, ed, 23, 59, 59, 999);
  if (end <= start) return { success: false, field: "endDate", error: "End date must be after the start date." };
  const days = (end.getTime() - start.getTime()) / 86400000;
  if (days > 731) return { success: false, field: "endDate", error: "A financial year cannot be longer than two years." };
  return { name, start, end };
}

async function overlap(tenantId: string, start: Date, end: Date, exceptId?: string) {
  return prisma.financialYear.findFirst({
    where: { tenantId, startDate: { lte: end }, endDate: { gte: start }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { name: true },
  });
}

export async function addFinancialYear(data: Input): Promise<Result> {
  try {
    const actor = await getActor();
    const p = parse(data);
    if ("success" in p) return p;
    const clash = await overlap(actor.tenantId, p.start, p.end);
    if (clash) return { success: false, field: "startDate", error: `These dates overlap ${clash.name}.` };
    const row = await prisma.financialYear.create({
      data: { tenantId: actor.tenantId, name: p.name, startDate: p.start, endDate: p.end, isClosed: false, ...stampCreate(actor) },
    });
    await audit(actor, "CREATE", "FinancialYear", row.id, { name: p.name, start: data.startDate, end: data.endDate });
    revalidatePath(PATH);
    return { success: true, id: row.id };
  } catch (e: any) {
    if (e?.code === "P2002") return { success: false, field: "name", error: "A financial year with that name already exists." };
    console.error("addFinancialYear", e);
    return { success: false, error: "Could not create the financial year." };
  }
}

export async function updateFinancialYear(id: string, data: Input): Promise<Result> {
  try {
    const actor = await getActor();
    const p = parse(data);
    if ("success" in p) return p;
    const fy = await prisma.financialYear.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!fy) return { success: false, error: "Financial year not found." };
    const datesChanged = fy.startDate.getTime() !== p.start.getTime() || fy.endDate.getTime() !== p.end.getTime();
    if (fy.isClosed && datesChanged) return { success: false, field: "startDate", error: "Re-open the year before changing its dates." };
    const clash = await overlap(actor.tenantId, p.start, p.end, id);
    if (clash) return { success: false, field: "startDate", error: `These dates overlap ${clash.name}.` };
    if (datesChanged) {
      const outside = await prisma.journalEntry.count({
        where: { tenantId: actor.tenantId, financialYearId: id, OR: [{ entryDate: { lt: p.start } }, { entryDate: { gt: p.end } }] },
      });
      if (outside) return { success: false, field: "startDate", error: `${outside} journal entr${outside === 1 ? "y" : "ies"} would fall outside the new dates.` };
    }
    await prisma.financialYear.updateMany({ where: { id, tenantId: actor.tenantId }, data: { name: p.name, startDate: p.start, endDate: p.end, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "FinancialYear", id, { name: p.name, start: data.startDate, end: data.endDate });
    revalidatePath(PATH);
    return { success: true, id };
  } catch (e: any) {
    if (e?.code === "P2002") return { success: false, field: "name", error: "A financial year with that name already exists." };
    console.error("updateFinancialYear", e);
    return { success: false, error: "Could not update the financial year." };
  }
}

export async function setFinancialYearClosed(id: string, isClosed: boolean): Promise<Result> {
  try {
    const actor = await getActor();
    const fy = await prisma.financialYear.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!fy) return { success: false, error: "Financial year not found." };
    if (fy.isClosed === isClosed) return { success: true, id };
    await prisma.financialYear.updateMany({ where: { id, tenantId: actor.tenantId }, data: { isClosed, ...stampUpdate(actor) } });
    await audit(actor, isClosed ? "CLOSE" : "REOPEN", "FinancialYear", id, { name: fy.name });
    revalidatePath(PATH);
    return { success: true, id };
  } catch (e) {
    console.error("setFinancialYearClosed", e);
    return { success: false, error: "Could not change the year status." };
  }
}

export async function deleteFinancialYear(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const fy = await prisma.financialYear.findFirst({
      where: { id, tenantId: actor.tenantId },
      include: { _count: { select: { journalEntries: true, budgets: true } } },
    });
    if (!fy) return { success: false, error: "Financial year not found." };
    if (fy._count.journalEntries > 0) return { success: false, error: `${fy.name} has ${fy._count.journalEntries} journal entries and cannot be deleted.` };
    if (fy._count.budgets > 0) return { success: false, error: `${fy.name} has budgets and cannot be deleted.` };
    await prisma.financialYear.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "FinancialYear", id, { name: fy.name });
    revalidatePath(PATH);
    return { success: true };
  } catch (e) {
    console.error("deleteFinancialYear", e);
    return { success: false, error: "Could not delete the financial year." };
  }
}
