"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";
import bcrypt from "bcryptjs";
import crypto from "crypto";

// =====================================
// OVERVIEW
// =====================================
export async function getUserOverviewStats() {
  const tenantId = await requireTenantId();
  const users = await prisma.user.findMany({
    where: { tenantUsers: { some: { tenantId } } },
    include: { tenantUsers: { where: { tenantId }, include: { role: true } } },
  });

  const total = users.length;
  const active = users.filter(u => u.status === "ACTIVE").length;
  const suspended = users.filter(u => u.status === "SUSPENDED").length;

  const pendingRequests = await prisma.userInvitation.count({
    where: { tenantId, status: "PENDING", expiresAt: { gt: new Date() } },
  });

  return { total, active, suspended, pendingRequests, recentUsers: users.slice(0, 5) };
}

export async function getAllUsers() {
  const tenantId = await requireTenantId();
  return await prisma.user.findMany({
    where: { tenantUsers: { some: { tenantId } } },
    select: {
      id: true,
      email: true,
      phoneNumber: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      // Only this school's membership (a user can belong to several schools).
      tenantUsers: { where: { tenantId }, include: { role: true, branch: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}


// =====================================
// USERS
// =====================================
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function revalidateUsers() {
  revalidatePath("/dashboard/registration/school-structure/users");
  revalidatePath("/dashboard/administration/users");
}

// Roles this school can assign: its own roles plus global (system-wide) roles.
export async function getAssignableRoles() {
  const tenantId = await requireTenantId();
  return prisma.role.findMany({ where: { OR: [{ tenantId }, { tenantId: null }] }, orderBy: { name: "asc" } });
}

async function checkRoleAndBranch(tenantId: string, roleId: string, branchId?: string | null) {
  const role = await prisma.role.findFirst({ where: { id: roleId, OR: [{ tenantId }, { tenantId: null }] }, select: { id: true } });
  if (!role) return "Select a valid role.";
  if (branchId) {
    const branch = await prisma.branch.findFirst({ where: { id: branchId, tenantId }, select: { id: true } });
    if (!branch) return "Select a valid branch.";
  }
  return null;
}

function temporaryPassword() {
  // 12 chars from an unambiguous alphabet; shown once to the admin who created the account.
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(12);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export async function createUser(data: { email: string; roleId: string; branchId?: string }) {
  try {
    const tenantId = await requireTenantId();
    const email = String(data.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return { success: false, error: "Enter a valid email address." };
    const invalid = await checkRoleAndBranch(tenantId, data.roleId, data.branchId);
    if (invalid) return { success: false, error: invalid };

    const existing = await prisma.user.findUnique({
      where: { email },
      include: { tenantUsers: { where: { tenantId }, select: { id: true } } },
    });
    if (existing?.tenantUsers.length) return { success: false, error: "That user already has access to this school." };

    let userId: string;
    let tempPassword: string | null = null;
    if (existing) {
      // Existing account (e.g. a staff member of another branch/school): just grant access here.
      await prisma.tenantUser.create({
        data: { userId: existing.id, tenantId, roleId: data.roleId, branchId: data.branchId || null },
      });
      userId = existing.id;
    } else {
      tempPassword = temporaryPassword();
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: await bcrypt.hash(tempPassword, 10),
          status: "ACTIVE",
          tenantUsers: { create: { tenantId, roleId: data.roleId, branchId: data.branchId || null } },
        },
      });
      userId = user.id;
    }

    await prisma.auditLog.create({
      data: { tenantId, userId, action: existing ? "User Access Granted" : "User Created", entityName: "User" },
    });

    revalidateUsers();
    return { success: true, userId, tempPassword, linkedExisting: !!existing };
  } catch (error: any) {
    console.error("createUser error:", error);
    return { success: false, error: "Failed to create user." };
  }
}

export async function updateUserAccess(userId: string, data: { roleId: string; branchId?: string | null }) {
  try {
    const tenantId = await requireTenantId();
    const invalid = await checkRoleAndBranch(tenantId, data.roleId, data.branchId);
    if (invalid) return { success: false, error: invalid };
    const membership = await prisma.tenantUser.findUnique({
      where: { userId_tenantId: { userId, tenantId } },
      include: { role: true },
    });
    if (!membership) return { success: false, error: "User not found in this school." };
    if (membership.roleId !== data.roleId && (await isLastAdmin(tenantId, membership.roleId, membership.role.name))) {
      return { success: false, error: "This is the only System Admin. Give another user that role first." };
    }
    await prisma.tenantUser.update({
      where: { id: membership.id },
      data: { roleId: data.roleId, branchId: data.branchId || null },
    });
    await prisma.auditLog.create({ data: { tenantId, userId, action: "User Access Changed", entityName: "User" } });
    revalidateUsers();
    return { success: true };
  } catch (error: any) {
    console.error("updateUserAccess error:", error);
    return { success: false, error: "Failed to update user." };
  }
}

// Kept for existing callers (administration/users).
export async function changeUserRole(userId: string, newRoleId: string) {
  const tenantId = await requireTenantId();
  const membership = await prisma.tenantUser.findUnique({ where: { userId_tenantId: { userId, tenantId } } });
  return updateUserAccess(userId, { roleId: newRoleId, branchId: membership?.branchId ?? null });
}

async function isLastAdmin(tenantId: string, roleId: string, roleName: string) {
  if (!/admin/i.test(roleName)) return false;
  const count = await prisma.tenantUser.count({ where: { tenantId, roleId } });
  return count <= 1;
}

export async function deleteUser(userId: string) {
  try {
    const tenantId = await requireTenantId();
    const session = await getSession();
    if (session?.userId === userId) return { success: false, error: "You cannot remove your own access." };
    const membership = await prisma.tenantUser.findUnique({
      where: { userId_tenantId: { userId, tenantId } },
      include: { role: true },
    });
    if (!membership) return { success: false, error: "User not found in this school." };
    if (await isLastAdmin(tenantId, membership.roleId, membership.role.name)) {
      return { success: false, error: "You cannot remove the only System Admin." };
    }
    // Removes access to this school only; the account and its history are kept.
    await prisma.tenantUser.delete({ where: { id: membership.id } });
    await prisma.auditLog.create({ data: { tenantId, userId, action: "User Access Removed", entityName: "User" } });
    revalidateUsers();
    return { success: true };
  } catch (error: any) {
    console.error("deleteUser error:", error);
    return { success: false, error: "Failed to remove user." };
  }
}

// =====================================
// GROUPS
// =====================================
export async function getGroups() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.userGroup.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    include: { _count: { select: { members: true } } },
    orderBy: { name: "asc" }
  });
}

export async function createGroup(data: { name: string; description: string }) {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const group = await prisma.userGroup.create({
    data: {
      tenantId: DEFAULT_TENANT_ID,
      name: data.name,
      description: data.description,
    }
  });
  revalidatePath("/dashboard/administration/users/groups");
  return { success: true, group };
}

export async function deleteGroup(groupId: string) {
  await prisma.userGroup.delete({
    where: { id: groupId }
  });
  revalidatePath("/dashboard/administration/users/groups");
  return { success: true };
}

export async function updateGroup(groupId: string, data: { name: string; description?: string }) {
  const group = await prisma.userGroup.update({
    where: { id: groupId },
    data: {
      name: data.name,
      description: data.description,
    }
  });
  revalidatePath("/dashboard/administration/users/groups");
  return { success: true, group };
}

// =====================================
// INVITATIONS
// =====================================
export async function getInvitations() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.userInvitation.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    include: { role: true },
    orderBy: { sentAt: "desc" }
  });
}

export async function createInvitation(data: { email: string; roleId: string }) {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const invitation = await prisma.userInvitation.create({
    data: {
      tenantId: DEFAULT_TENANT_ID,
      email: data.email,
      roleId: data.roleId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days
    }
  });
  
  revalidatePath("/dashboard/administration/users/invitations");
  return { success: true, invitation };
}

export async function revokeInvitation(invitationId: string) {
  await prisma.userInvitation.update({
    where: { id: invitationId },
    data: { status: "REVOKED" }
  });
  revalidatePath("/dashboard/administration/users/invitations");
  return { success: true };
}

export async function resendInvitation(invitationId: string) {
  await prisma.userInvitation.update({
    where: { id: invitationId },
    data: { sentAt: new Date(), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) }
  });
  revalidatePath("/dashboard/administration/users/invitations");
  return { success: true };
}

// =====================================
// ACCESS REQUESTS
// =====================================
export async function getAccessRequests() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.accessRequest.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    include: { user: { include: { tenantUsers: { include: { role: true } } } } },
    orderBy: { createdAt: "desc" }
  });
}

export async function approveRequest(requestId: string) {
  await prisma.accessRequest.update({
    where: { id: requestId },
    data: { status: "APPROVED", resolvedAt: new Date() }
  });
  revalidatePath("/dashboard/administration/users/requests");
  return { success: true };
}

export async function rejectRequest(requestId: string) {
  await prisma.accessRequest.update({
    where: { id: requestId },
    data: { status: "REJECTED", resolvedAt: new Date() }
  });
  revalidatePath("/dashboard/administration/users/requests");
  return { success: true };
}

// =====================================
// ACTIVITY LOGS
// =====================================
export async function getActivityLogs() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.auditLog.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    include: { user: true },
    orderBy: { createdAt: "desc" },
    take: 50
  });
}
