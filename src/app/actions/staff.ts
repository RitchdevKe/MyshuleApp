"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit, type Actor } from "@/lib/ownership";
import type { Department } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMIN_ROLE_RE = /admin|owner|principal/i;
const DEPARTMENTS: Department[] = ["ACADEMICS", "ADMINISTRATION", "TRANSPORT", "KITCHEN", "SUPPORT"];

/** Mutations here require an admin role in the current school (checked against the DB). */
async function adminActor(): Promise<{ actor: Actor; error?: undefined } | { actor?: undefined; error: string }> {
  const actor = await getActor();
  const membership = await prisma.tenantUser.findUnique({
    where: { userId_tenantId: { userId: actor.userId, tenantId: actor.tenantId } },
    include: { role: { select: { name: true } } },
  });
  if (!membership || !ADMIN_ROLE_RE.test(membership.role.name)) {
    return { error: "Only school administrators can manage staff accounts and roles." };
  }
  return { actor };
}

function revalidateStaff() {
  revalidatePath("/dashboard/administration/users/users");
  revalidatePath("/dashboard/human-resources/employees");
}

export async function getStaff() {
  const tenantId = await requireTenantId();
  return await prisma.staff.findMany({
    where: { tenantId },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          tenantUsers: { where: { tenantId }, include: { role: true } },
        },
      },
    },
    orderBy: { firstName: "asc" },
  });
}

/** Roles this school can assign: its own roles plus global (system-wide) roles such as System Admin. Read-only. */
export async function getRoles() {
  const tenantId = await requireTenantId();
  return prisma.role.findMany({
    where: { OR: [{ tenantId }, { tenantId: null }] },
    orderBy: { name: "asc" },
  });
}

function temporaryPassword() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.randomBytes(12), (b) => alphabet[b % alphabet.length]).join("");
}

export async function createStaff(data: {
  email: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  department: any;
  employeeNumber: string;
  roleId: string;
}) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const tenantId = actor.tenantId;

    const email = String(data.email || "").trim().toLowerCase();
    const firstName = String(data.firstName || "").trim();
    const lastName = String(data.lastName || "").trim();
    const jobTitle = String(data.jobTitle || "").trim();
    const employeeNumber = String(data.employeeNumber || "").trim();
    if (!firstName || !lastName) return { success: false, error: "First and last name are required." };
    if (!EMAIL_RE.test(email)) return { success: false, error: "Enter a valid email address." };
    if (!employeeNumber) return { success: false, error: "Employee number is required." };
    if (!jobTitle) return { success: false, error: "Job title is required." };
    if (!DEPARTMENTS.includes(data.department)) return { success: false, error: "Select a valid department." };
    const role = await prisma.role.findFirst({ where: { id: data.roleId, OR: [{ tenantId }, { tenantId: null }] }, select: { id: true } });
    if (!role) return { success: false, error: "Select a valid role." };

    const [existingUser, dupNumber] = await Promise.all([
      prisma.user.findUnique({ where: { email }, select: { id: true } }),
      prisma.staff.findFirst({ where: { tenantId, employeeNumber: { equals: employeeNumber, mode: "insensitive" } }, select: { id: true } }),
    ]);
    if (existingUser) return { success: false, error: "A user with that email already exists. Use Users > grant access instead." };
    if (dupNumber) return { success: false, error: "That employee number is already in use in this school." };

    const tempPassword = temporaryPassword();
    const passwordHash = await bcrypt.hash(tempPassword, 10);
    const staff = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email, passwordHash, status: "ACTIVE" } });
      await tx.tenantUser.create({ data: { userId: user.id, tenantId, roleId: data.roleId, ...stampCreate(actor) } });
      return tx.staff.create({
        data: { tenantId, userId: user.id, employeeNumber, firstName, lastName, jobTitle, department: data.department, hireDate: new Date() },
      });
    }, { maxWait: 15000, timeout: 30000 });

    await audit(actor, "CREATE", "Staff", staff.id, { email, employeeNumber, roleId: data.roleId, userId: staff.userId });
    revalidateStaff();
    // The temporary password is shown once to the admin (no email gateway).
    return { success: true, id: staff.id, tempPassword };
  } catch (error) {
    console.error("createStaff error:", error);
    return { success: false, error: "Failed to create staff member." };
  }
}

export async function suspendStaff(id: string) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const staff = await prisma.staff.findFirst({ where: { id, tenantId: actor.tenantId }, select: { userId: true } });
    if (!staff) return { success: false, error: "Staff member not found." };
    if (staff.userId === actor.userId) return { success: false, error: "You cannot suspend yourself." };
    await prisma.staff.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "ON_LEAVE" } });
    await audit(actor, "SUSPEND", "Staff", id, { status: "ON_LEAVE" });
    revalidateStaff();
    return { success: true };
  } catch (error) {
    console.error("suspendStaff error:", error);
    return { success: false, error: "Failed to suspend staff member." };
  }
}

export async function createRole(name: string) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const clean = String(name || "").trim();
    if (clean.length < 2) return { success: false, error: "Role name must be at least 2 characters." };
    const dup = await prisma.role.findFirst({
      where: { name: { equals: clean, mode: "insensitive" }, OR: [{ tenantId: actor.tenantId }, { tenantId: null }] },
      select: { id: true },
    });
    if (dup) return { success: false, error: "A role with that name already exists." };
    const role = await prisma.role.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), name: clean } });
    await audit(actor, "CREATE", "Role", role.id, { name: clean });
    revalidatePath("/dashboard/administration/roles/roles");
    return { success: true, role };
  } catch (error) {
    console.error("createRole error:", error);
    return { success: false, error: "Failed to create role." };
  }
}

export async function deleteRole(id: string) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const role = await prisma.role.findFirst({ where: { id, tenantId: actor.tenantId }, select: { id: true, name: true } });
    if (!role) return { success: false, error: "Role not found (system roles cannot be deleted)." };
    // TenantUser.role cascades on delete: never remove a role that people still hold.
    const holders = await prisma.tenantUser.count({ where: { roleId: id } });
    if (holders) return { success: false, error: `${holders} user(s) still have this role. Reassign them first.` };
    await prisma.role.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Role", id, { name: role.name });
    revalidatePath("/dashboard/administration/roles/roles");
    return { success: true };
  } catch (error) {
    console.error("deleteRole error:", error);
    return { success: false, error: "Failed to delete role (it may still be in use)." };
  }
}

export async function updateRole(id: string, name: string) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const clean = String(name || "").trim();
    if (clean.length < 2) return { success: false, error: "Role name must be at least 2 characters." };
    const dup = await prisma.role.findFirst({
      where: { name: { equals: clean, mode: "insensitive" }, NOT: { id }, OR: [{ tenantId: actor.tenantId }, { tenantId: null }] },
      select: { id: true },
    });
    if (dup) return { success: false, error: "A role with that name already exists." };
    const res = await prisma.role.updateMany({ where: { id, tenantId: actor.tenantId }, data: { name: clean, ...stampUpdate(actor) } });
    if (!res.count) return { success: false, error: "Role not found (system roles cannot be renamed)." };
    await audit(actor, "UPDATE", "Role", id, { name: clean });
    revalidatePath("/dashboard/administration/roles/roles");
    return { success: true };
  } catch (error) {
    console.error("updateRole error:", error);
    return { success: false, error: "Failed to update role." };
  }
}

export async function updateStaff(id: string, data: {
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
  department?: any;
  employeeNumber?: string;
}) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const tenantId = actor.tenantId;
    const fields: { firstName?: string; lastName?: string; jobTitle?: string; department?: Department; employeeNumber?: string } = {};
    if (data.firstName !== undefined) fields.firstName = String(data.firstName).trim();
    if (data.lastName !== undefined) fields.lastName = String(data.lastName).trim();
    if (data.jobTitle !== undefined) fields.jobTitle = String(data.jobTitle).trim();
    if (data.employeeNumber !== undefined) fields.employeeNumber = String(data.employeeNumber).trim();
    if (data.department !== undefined) {
      if (!DEPARTMENTS.includes(data.department)) return { success: false, error: "Select a valid department." };
      fields.department = data.department;
    }
    if (fields.firstName === "" || fields.lastName === "") return { success: false, error: "First and last name are required." };
    if (fields.employeeNumber === "") return { success: false, error: "Employee number is required." };
    if (fields.employeeNumber) {
      const dup = await prisma.staff.findFirst({
        where: { tenantId, employeeNumber: { equals: fields.employeeNumber, mode: "insensitive" }, NOT: { id } },
        select: { id: true },
      });
      if (dup) return { success: false, error: "That employee number is already in use in this school." };
    }
    const res = await prisma.staff.updateMany({ where: { id, tenantId }, data: fields });
    if (!res.count) return { success: false, error: "Staff member not found." };
    await audit(actor, "UPDATE", "Staff", id, { changed: Object.keys(fields) });
    revalidateStaff();
    return { success: true };
  } catch (error) {
    console.error("updateStaff error:", error);
    return { success: false, error: "Failed to update staff member." };
  }
}
