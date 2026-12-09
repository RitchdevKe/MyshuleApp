"use server";

import prisma from "@/lib/prisma";
import type { Department } from "@prisma/client";
import { Department as DepartmentEnum } from "@prisma/client";
import { getActor, stampUpdate, audit } from "@/lib/ownership";

export type StructureInput = { name: string; grade: string; baseRangeMin: number; baseRangeMax: number; department?: string | null };
export type Result = { success: true; id?: string } | { success: false; error: string; field?: string };

function validate(d: StructureInput): Result | null {
  const name = (d.name ?? "").trim();
  if (!name) return { success: false, field: "name", error: "Name is required." };
  if (name.length > 80) return { success: false, field: "name", error: "Name is too long (max 80 characters)." };
  if (!(d.grade ?? "").trim()) return { success: false, field: "grade", error: "Grade is required." };
  if (!Number.isFinite(d.baseRangeMin) || d.baseRangeMin <= 0) return { success: false, field: "baseRangeMin", error: "Minimum basic pay must be more than 0." };
  if (!Number.isFinite(d.baseRangeMax) || d.baseRangeMax <= 0) return { success: false, field: "baseRangeMax", error: "Maximum basic pay must be more than 0." };
  if (d.baseRangeMin > d.baseRangeMax) return { success: false, field: "baseRangeMax", error: "Maximum must be greater than or equal to the minimum." };
  if (d.department && !(d.department in DepartmentEnum)) return { success: false, field: "department", error: "Unknown department." };
  return null;
}

async function nameTaken(tenantId: string, name: string, exceptId?: string) {
  const hit = await prisma.salaryStructure.findFirst({
    where: { tenantId, name: { equals: name.trim(), mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  return !!hit;
}

export async function createSalaryStructure(data: StructureInput): Promise<Result> {
  const actor = await getActor();
  const bad = validate(data);
  if (bad) return bad;
  try {
    if (await nameTaken(actor.tenantId, data.name)) return { success: false, field: "name", error: "A salary structure with this name already exists." };
    const row = await prisma.salaryStructure.create({
      data: {
        tenantId: actor.tenantId,
        // SalaryStructure.department is the department the scale is for (not the creator's), so only user stamps here.
        createdById: actor.userId,
        updatedById: actor.userId,
        name: data.name.trim(),
        grade: data.grade.trim(),
        baseRangeMin: data.baseRangeMin,
        baseRangeMax: data.baseRangeMax,
        department: (data.department || null) as Department | null,
      },
    });
    await audit(actor, "CREATE", "SalaryStructure", row.id, { name: row.name, min: row.baseRangeMin, max: row.baseRangeMax });
    return { success: true, id: row.id };
  } catch (e) {
    console.error("createSalaryStructure", e);
    return { success: false, error: "Could not save the salary structure." };
  }
}

export async function updateSalaryStructure(id: string, data: StructureInput): Promise<Result> {
  const actor = await getActor();
  const bad = validate(data);
  if (bad) return bad;
  try {
    if (await nameTaken(actor.tenantId, data.name, id)) return { success: false, field: "name", error: "A salary structure with this name already exists." };
    const n = await prisma.salaryStructure.updateMany({
      where: { id, tenantId: actor.tenantId },
      data: {
        name: data.name.trim(),
        grade: data.grade.trim(),
        baseRangeMin: data.baseRangeMin,
        baseRangeMax: data.baseRangeMax,
        department: (data.department || null) as Department | null,
        ...stampUpdate(actor),
      },
    });
    if (!n.count) return { success: false, error: "Salary structure not found." };
    await audit(actor, "UPDATE", "SalaryStructure", id, { name: data.name, min: data.baseRangeMin, max: data.baseRangeMax });
    return { success: true, id };
  } catch (e) {
    console.error("updateSalaryStructure", e);
    return { success: false, error: "Could not update the salary structure." };
  }
}

export async function deleteSalaryStructure(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const staff = await prisma.staff.count({ where: { tenantId: actor.tenantId, salaryStructureId: id } });
    if (staff) return { success: false, error: `${staff} staff member(s) are on this structure. Move them to another structure first.` };
    const n = await prisma.salaryStructure.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (!n.count) return { success: false, error: "Salary structure not found." };
    await audit(actor, "DELETE", "SalaryStructure", id);
    return { success: true };
  } catch (e) {
    console.error("deleteSalaryStructure", e);
    return { success: false, error: "Could not delete the salary structure." };
  }
}

/** Puts the given staff on a structure (structureId null removes them from any structure). */
export async function assignStaffToStructure(structureId: string | null, staffIds: string[]): Promise<Result & { count?: number }> {
  const actor = await getActor();
  if (!staffIds.length) return { success: false, error: "Select at least one staff member." };
  try {
    if (structureId) {
      const ok = await prisma.salaryStructure.count({ where: { id: structureId, tenantId: actor.tenantId } });
      if (!ok) return { success: false, error: "Salary structure not found." };
    }
    const n = await prisma.staff.updateMany({
      where: { id: { in: staffIds }, tenantId: actor.tenantId },
      data: { salaryStructureId: structureId, ...stampUpdate(actor) },
    });
    await audit(actor, "UPDATE", "Staff", null, { salaryStructureId: structureId, staffIds });
    return { success: true, count: n.count };
  } catch (e) {
    console.error("assignStaffToStructure", e);
    return { success: false, error: "Could not update staff assignments." };
  }
}
