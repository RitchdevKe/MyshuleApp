"use server";

import prisma from "@/lib/prisma";
import { ScaleType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

const GRADING_PATHS = ["/dashboard/settings/academic/grading", "/dashboard/settings/academic/setup"];
const VALID_SCALE_TYPES = Object.values(ScaleType) as string[];

function revalidateGrading() {
  for (const p of GRADING_PATHS) revalidatePath(p);
}

export async function getGradingScales() {
  const tenantId = await requireTenantId();
  return await prisma.gradingScale.findMany({
    where: { tenantId },
    include: {
      ranges: {
        orderBy: { minScore: "desc" },
        include: { _count: { select: { examResults: true } } },
      },
    },
    orderBy: { name: "asc" },
  });
}

async function findScale(id: string, tenantId: string) {
  return prisma.gradingScale.findFirst({ where: { id, tenantId }, include: { ranges: true } });
}

export async function createGradingScale(data: { name: string; scaleType: ScaleType }) {
  try {
    const tenantId = await requireTenantId();
    const name = String(data.name || "").trim();
    if (!name) return { success: false, error: "Scale name is required." };
    if (!VALID_SCALE_TYPES.includes(data.scaleType)) return { success: false, error: "Choose a valid scale type." };
    const result = await prisma.gradingScale.create({ data: { tenantId, name, scaleType: data.scaleType } });
    revalidateGrading();
    return { success: true, id: result.id };
  } catch (error: any) {
    console.error("createGradingScale error:", error);
    return { success: false, error: "Failed to create grading scale." };
  }
}

export async function updateGradingScale(id: string, data: { name: string; scaleType: ScaleType }) {
  try {
    const tenantId = await requireTenantId();
    const name = String(data.name || "").trim();
    if (!name) return { success: false, error: "Scale name is required." };
    if (!VALID_SCALE_TYPES.includes(data.scaleType)) return { success: false, error: "Choose a valid scale type." };
    const res = await prisma.gradingScale.updateMany({ where: { id, tenantId }, data: { name, scaleType: data.scaleType } });
    if (res.count === 0) return { success: false, error: "Grading scale not found." };
    revalidateGrading();
    return { success: true };
  } catch (error: any) {
    console.error("updateGradingScale error:", error);
    return { success: false, error: "Failed to update grading scale." };
  }
}

export async function deleteGradingScale(id: string) {
  try {
    const tenantId = await requireTenantId();
    const scale = await findScale(id, tenantId);
    if (!scale) return { success: false, error: "Grading scale not found." };
    const used = await prisma.examResult.count({ where: { gradeId: { in: scale.ranges.map((r) => r.id) } } });
    if (used > 0) {
      return { success: false, error: `Cannot delete ${scale.name}: ${used} exam result(s) are graded with it.` };
    }
    await prisma.gradingScale.delete({ where: { id: scale.id } });
    revalidateGrading();
    return { success: true };
  } catch (error: any) {
    console.error("deleteGradingScale error:", error);
    return { success: false, error: "Failed to delete grading scale." };
  }
}

type RangeInput = {
  gradeLabel: string;
  minScore: number;
  maxScore: number;
  defaultRemarks?: string;
};

function validateRange(data: RangeInput, siblings: { id: string; minScore: number; maxScore: number; gradeLabel: string }[], selfId?: string) {
  const label = String(data.gradeLabel || "").trim();
  if (!label) return "Grade label is required.";
  const min = Number(data.minScore);
  const max = Number(data.maxScore);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return "Min and max scores must be numbers.";
  if (min < 0) return "Scores cannot be negative.";
  if (min > max) return "Min score cannot be greater than max score.";
  for (const r of siblings) {
    if (r.id === selfId) continue;
    if (r.gradeLabel.trim().toLowerCase() === label.toLowerCase()) return `Grade "${label}" already exists in this scale.`;
    if (min <= r.maxScore && max >= r.minScore) return `This range overlaps grade ${r.gradeLabel} (${r.minScore}–${r.maxScore}).`;
  }
  return null;
}

export async function createGradingScaleRange(data: RangeInput & { gradingScaleId: string }) {
  try {
    const tenantId = await requireTenantId();
    const scale = await findScale(data.gradingScaleId, tenantId);
    if (!scale) return { success: false, error: "Grading scale not found." };
    const invalid = validateRange(data, scale.ranges);
    if (invalid) return { success: false, error: invalid };
    const result = await prisma.gradingScaleRange.create({
      data: {
        gradingScaleId: scale.id,
        gradeLabel: data.gradeLabel.trim(),
        minScore: Number(data.minScore),
        maxScore: Number(data.maxScore),
        defaultRemarks: data.defaultRemarks?.trim() || null,
      },
    });
    revalidateGrading();
    return { success: true, id: result.id };
  } catch (error: any) {
    console.error("createGradingScaleRange error:", error);
    return { success: false, error: "Failed to add grade." };
  }
}

export async function updateGradingScaleRange(id: string, data: RangeInput) {
  try {
    const tenantId = await requireTenantId();
    const range = await prisma.gradingScaleRange.findFirst({
      where: { id, gradingScale: { tenantId } },
      include: { gradingScale: { include: { ranges: true } } },
    });
    if (!range) return { success: false, error: "Grade not found." };
    const invalid = validateRange(data, range.gradingScale.ranges, range.id);
    if (invalid) return { success: false, error: invalid };
    await prisma.gradingScaleRange.update({
      where: { id: range.id },
      data: {
        gradeLabel: data.gradeLabel.trim(),
        minScore: Number(data.minScore),
        maxScore: Number(data.maxScore),
        defaultRemarks: data.defaultRemarks?.trim() || null,
      },
    });
    revalidateGrading();
    return { success: true };
  } catch (error: any) {
    console.error("updateGradingScaleRange error:", error);
    return { success: false, error: "Failed to update grade." };
  }
}

export async function deleteGradingScaleRange(id: string) {
  try {
    const tenantId = await requireTenantId();
    const range = await prisma.gradingScaleRange.findFirst({
      where: { id, gradingScale: { tenantId } },
      include: { _count: { select: { examResults: true } } },
    });
    if (!range) return { success: false, error: "Grade not found." };
    if (range._count.examResults > 0) {
      return { success: false, error: `Cannot delete grade ${range.gradeLabel}: ${range._count.examResults} exam result(s) use it.` };
    }
    await prisma.gradingScaleRange.delete({ where: { id: range.id } });
    revalidateGrading();
    return { success: true };
  } catch (error: any) {
    console.error("deleteGradingScaleRange error:", error);
    return { success: false, error: "Failed to delete grade." };
  }
}
