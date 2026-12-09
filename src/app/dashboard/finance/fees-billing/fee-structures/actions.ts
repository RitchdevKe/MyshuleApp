"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { audit, getActor, stampCreate, stampUpdate, userNames } from "@/lib/ownership";

const PATHS = ["/dashboard/finance/fees-billing/fee-structures", "/dashboard/settings/finance/fee-structures", "/dashboard/finance/fees-billing/billing-runs"];
const revalidate = () => PATHS.forEach((p) => revalidatePath(p));
const str = (v: unknown) => String(v ?? "").trim();
const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getFeeStructures() {
  const tenantId = await requireTenantId();
  const rows = await prisma.feeStructure.findMany({
    where: { tenantId },
    include: { academicYear: true, class: true, items: { orderBy: { name: "asc" } } },
    orderBy: [{ academicYear: { name: "desc" } }, { class: { name: "asc" } }, { name: "asc" }],
  });
  const names = await userNames(tenantId, rows.map((r) => r.createdById));
  return rows.map((r) => ({ ...r, createdByName: r.createdById ? names.get(r.createdById) ?? null : null }));
}

export async function getAcademicYears() {
  const tenantId = await requireTenantId();
  return prisma.academicYear.findMany({ where: { tenantId }, orderBy: { startDate: "desc" } });
}

export async function getClasses() {
  const tenantId = await requireTenantId();
  return prisma.class.findMany({ where: { tenantId }, orderBy: { name: "asc" } });
}

type FeeInput = { name: string; academicYearId: string; classId: string; items: { name: string; amount: number }[] };

async function validate(tenantId: string, data: FeeInput) {
  const name = str(data.name);
  if (!name) return { error: "Structure name is required." };
  if (name.length > 120) return { error: "Structure name is too long (max 120 characters)." };
  const items = (data.items || []).map((i) => ({ name: str(i.name), amount: round2(Number(i.amount)) }));
  if (items.length === 0) return { error: "Add at least one fee item." };
  if (items.some((i) => !i.name)) return { error: "Every fee item needs a name." };
  if (items.some((i) => !Number.isFinite(i.amount) || i.amount < 0)) return { error: "Fee amounts must be zero or more." };
  const lower = items.map((i) => i.name.toLowerCase());
  if (new Set(lower).size !== lower.length) return { error: "Two fee items have the same name." };
  const totalAmount = round2(items.reduce((s, i) => s + i.amount, 0));
  if (totalAmount <= 0) return { error: "The structure total must be more than zero." };
  const [year, cls] = await Promise.all([
    prisma.academicYear.findFirst({ where: { id: data.academicYearId, tenantId } }),
    prisma.class.findFirst({ where: { id: data.classId, tenantId } }),
  ]);
  if (!year) return { error: "Select a valid academic year." };
  if (!cls) return { error: "Select a valid class." };
  return { name, items, totalAmount };
}

const DUPLICATE = "A fee structure with this name already exists for that class and year.";

export async function createFeeStructure(data: FeeInput) {
  try {
    const actor = await getActor();
    const v = await validate(actor.tenantId, data);
    if ("error" in v) return { success: false, error: v.error };
    const row = await prisma.feeStructure.create({
      data: {
        tenantId: actor.tenantId,
        ...stampCreate(actor),
        name: v.name,
        academicYearId: data.academicYearId,
        classId: data.classId,
        totalAmount: v.totalAmount,
        items: { create: v.items.map((i) => ({ ...i, ...stampCreate(actor) })) },
      },
    });
    await audit(actor, "CREATE", "FeeStructure", row.id, { name: row.name, totalAmount: row.totalAmount, items: v.items.length });
    revalidate();
    return { success: true, id: row.id };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: DUPLICATE };
    console.error("createFeeStructure error:", error);
    return { success: false, error: "Failed to create fee structure." };
  }
}

export async function updateFeeStructure(id: string, data: FeeInput) {
  try {
    const actor = await getActor();
    const existing = await prisma.feeStructure.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!existing) return { success: false, error: "Fee structure not found." };
    const v = await validate(actor.tenantId, data);
    if ("error" in v) return { success: false, error: v.error };
    await prisma.$transaction([
      prisma.feeItem.deleteMany({ where: { feeStructureId: existing.id } }),
      prisma.feeStructure.update({
        where: { id: existing.id },
        data: {
          ...stampUpdate(actor),
          name: v.name,
          academicYearId: data.academicYearId,
          classId: data.classId,
          totalAmount: v.totalAmount,
          items: { create: v.items.map((i) => ({ ...i, ...stampCreate(actor) })) },
        },
      }),
    ]);
    await audit(actor, "UPDATE", "FeeStructure", id, { name: v.name, from: existing.totalAmount, to: v.totalAmount, items: v.items.length });
    revalidate();
    return { success: true };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: DUPLICATE };
    console.error("updateFeeStructure error:", error);
    return { success: false, error: "Failed to update fee structure." };
  }
}

export async function deleteFeeStructure(id: string) {
  try {
    const actor = await getActor();
    const existing = await prisma.feeStructure.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!existing) return { success: false, error: "Fee structure not found." };
    // Invoices copy the items, so deleting a structure never changes issued invoices.
    await prisma.feeStructure.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "FeeStructure", id, { name: existing.name, totalAmount: existing.totalAmount });
    revalidate();
    return { success: true };
  } catch (error: any) {
    console.error("deleteFeeStructure error:", error);
    return { success: false, error: "Failed to delete fee structure." };
  }
}
