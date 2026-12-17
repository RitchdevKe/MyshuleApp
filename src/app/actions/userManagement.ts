"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit, type Actor } from "@/lib/ownership";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { loadSignInPolicy } from "@/lib/signin-security";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMIN_ROLE_RE = /admin|owner|principal/i;
const INVITE_DAYS = 7;

/**
 * Every mutating action in this file requires the signed-in user to hold an admin role
 * (System Admin / School Owner / Principal) in the current school. Checked against the DB,
 * not only the session cookie, so a revoked role takes effect immediately.
 */
async function adminActor(): Promise<{ actor: Actor; error?: undefined } | { actor?: undefined; error: string }> {
  const actor = await getActor();
  const membership = await prisma.tenantUser.findUnique({
    where: { userId_tenantId: { userId: actor.userId, tenantId: actor.tenantId } },
    include: { role: { select: { name: true } } },
  });
  if (!membership || !ADMIN_ROLE_RE.test(membership.role.name)) {
    return { error: "Only school administrators can manage users and access." };
  }
  return { actor };
}

// =====================================
// OVERVIEW
// =====================================
export async function getUserOverviewStats() {
  const tenantId = await requireTenantId();
  const users = await prisma.user.findMany({
    where: { tenantUsers: { some: { tenantId } } },
    include: { tenantUsers: { where: { tenantId }, include: { role: true } } },
    orderBy: { createdAt: "desc" },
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
  if (!roleId) return "Select a role.";
  const role = await prisma.role.findFirst({ where: { id: roleId, OR: [{ tenantId }, { tenantId: null }] }, select: { id: true } });
  if (!role) return "Select a valid role.";
  if (branchId) {
    const branch = await prisma.branch.findFirst({ where: { id: branchId, tenantId }, select: { id: true } });
    if (!branch) return "Select a valid branch.";
  }
  return null;
}

function temporaryPassword(length = 12) {
  // At least 12 chars (or the school's minimum) from an unambiguous alphabet; shown once to the admin who created the account.
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(Math.max(12, length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export async function createUser(data: { email: string; roleId: string; branchId?: string }) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const tenantId = actor.tenantId;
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
        data: { userId: existing.id, tenantId, roleId: data.roleId, branchId: data.branchId || null, ...stampCreate(actor) },
      });
      userId = existing.id;
    } else {
      tempPassword = temporaryPassword((await loadSignInPolicy(tenantId)).minPasswordLength);
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: await bcrypt.hash(tempPassword, 10),
          status: "ACTIVE",
          tenantUsers: { create: { tenantId, roleId: data.roleId, branchId: data.branchId || null, ...stampCreate(actor) } },
        },
      });
      userId = user.id;
    }

    await audit(actor, existing ? "User Access Granted" : "User Created", "User", userId, { email, roleId: data.roleId });

    revalidateUsers();
    return { success: true, userId, tempPassword, linkedExisting: !!existing };
  } catch (error: any) {
    console.error("createUser error:", error);
    return { success: false, error: "Failed to create user." };
  }
}

export async function updateUserAccess(userId: string, data: { roleId: string; branchId?: string | null }) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const tenantId = actor.tenantId;
    const invalid = await checkRoleAndBranch(tenantId, data.roleId, data.branchId);
    if (invalid) return { success: false, error: invalid };
    const membership = await prisma.tenantUser.findUnique({
      where: { userId_tenantId: { userId, tenantId } },
      include: { role: true },
    });
    if (!membership) return { success: false, error: "User not found in this school." };
    if (membership.roleId !== data.roleId) {
      if (userId === actor.userId) return { success: false, error: "You cannot change your own role. Ask another administrator." };
      if (await isLastAdmin(tenantId, membership.roleId, membership.role.name)) {
        return { success: false, error: "This is the only System Admin. Give another user that role first." };
      }
    }
    await prisma.tenantUser.updateMany({
      where: { id: membership.id, tenantId },
      data: { roleId: data.roleId, branchId: data.branchId || null, ...stampUpdate(actor) },
    });
    await audit(actor, "User Access Changed", "User", userId, { fromRoleId: membership.roleId, toRoleId: data.roleId });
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
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const tenantId = actor.tenantId;
    if (actor.userId === userId) return { success: false, error: "You cannot remove your own access." };
    const membership = await prisma.tenantUser.findUnique({
      where: { userId_tenantId: { userId, tenantId } },
      include: { role: true },
    });
    if (!membership) return { success: false, error: "User not found in this school." };
    if (await isLastAdmin(tenantId, membership.roleId, membership.role.name)) {
      return { success: false, error: "You cannot remove the only System Admin." };
    }
    // Removes access to this school only; the account and its history are kept.
    await prisma.tenantUser.deleteMany({ where: { id: membership.id, tenantId } });
    await audit(actor, "User Access Removed", "User", userId, { roleId: membership.roleId });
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
  const tenantId = await requireTenantId();
  return await prisma.userGroup.findMany({
    where: { tenantId },
    include: { _count: { select: { members: true } } },
    orderBy: { name: "asc" }
  });
}

async function groupNameTaken(tenantId: string, name: string, exceptId?: string) {
  const dup = await prisma.userGroup.findFirst({
    where: { tenantId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true },
  });
  return !!dup;
}

export async function createGroup(data: { name: string; description: string }) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const name = String(data.name || "").trim();
    if (name.length < 2) return { success: false, error: "Group name must be at least 2 characters." };
    if (await groupNameTaken(actor.tenantId, name)) return { success: false, error: "A group with that name already exists." };
    const group = await prisma.userGroup.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), name, description: String(data.description || "").trim() || null },
      include: { _count: { select: { members: true } } },
    });
    await audit(actor, "CREATE", "UserGroup", group.id, { name });
    revalidatePath("/dashboard/administration/users/groups");
    return { success: true, group };
  } catch (error) {
    console.error("createGroup error:", error);
    return { success: false, error: "Failed to create group." };
  }
}

export async function deleteGroup(groupId: string) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const res = await prisma.userGroup.deleteMany({ where: { id: groupId, tenantId: actor.tenantId } });
    if (!res.count) return { success: false, error: "Group not found." };
    await audit(actor, "DELETE", "UserGroup", groupId);
    revalidatePath("/dashboard/administration/users/groups");
    return { success: true };
  } catch (error) {
    console.error("deleteGroup error:", error);
    return { success: false, error: "Failed to delete group." };
  }
}

export async function updateGroup(groupId: string, data: { name: string; description?: string }) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const name = String(data.name || "").trim();
    if (name.length < 2) return { success: false, error: "Group name must be at least 2 characters." };
    if (await groupNameTaken(actor.tenantId, name, groupId)) return { success: false, error: "A group with that name already exists." };
    const res = await prisma.userGroup.updateMany({
      where: { id: groupId, tenantId: actor.tenantId },
      data: { name, description: String(data.description || "").trim() || null, ...stampUpdate(actor) },
    });
    if (!res.count) return { success: false, error: "Group not found." };
    await audit(actor, "UPDATE", "UserGroup", groupId, { name });
    revalidatePath("/dashboard/administration/users/groups");
    return { success: true };
  } catch (error) {
    console.error("updateGroup error:", error);
    return { success: false, error: "Failed to update group." };
  }
}

// =====================================
// INVITATIONS
// There is no email gateway: invitations are recorded and must be shared by the admin manually.
// =====================================
export async function getInvitations() {
  const tenantId = await requireTenantId();
  return await prisma.userInvitation.findMany({
    where: { tenantId },
    include: { role: true },
    orderBy: { sentAt: "desc" }
  });
}

export async function createInvitation(data: { email: string; roleId: string }) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const tenantId = actor.tenantId;
    const email = String(data.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return { success: false, error: "Enter a valid email address." };
    const invalid = await checkRoleAndBranch(tenantId, data.roleId);
    if (invalid) return { success: false, error: invalid };
    const member = await prisma.tenantUser.findFirst({ where: { tenantId, user: { email } }, select: { id: true } });
    if (member) return { success: false, error: "That person already has access to this school." };
    const pending = await prisma.userInvitation.findFirst({
      where: { tenantId, email, status: "PENDING", expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (pending) return { success: false, error: "There is already a pending invitation for that email. Use Resend instead." };
    const invitation = await prisma.userInvitation.create({
      data: {
        tenantId,
        ...stampCreate(actor),
        email,
        roleId: data.roleId,
        expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
      },
      include: { role: true },
    });
    await audit(actor, "CREATE", "UserInvitation", invitation.id, { email, roleId: data.roleId, emailed: false });
    revalidatePath("/dashboard/administration/users/invitations");
    return { success: true, invitation };
  } catch (error) {
    console.error("createInvitation error:", error);
    return { success: false, error: "Failed to record invitation." };
  }
}

export async function revokeInvitation(invitationId: string) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const res = await prisma.userInvitation.updateMany({
      where: { id: invitationId, tenantId: actor.tenantId, status: "PENDING" },
      data: { status: "REVOKED", ...stampUpdate(actor) },
    });
    if (!res.count) return { success: false, error: "Invitation not found or no longer pending." };
    await audit(actor, "REVOKE", "UserInvitation", invitationId);
    revalidatePath("/dashboard/administration/users/invitations");
    return { success: true };
  } catch (error) {
    console.error("revokeInvitation error:", error);
    return { success: false, error: "Failed to revoke invitation." };
  }
}

export async function resendInvitation(invitationId: string) {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    // No email gateway: "resend" renews the expiry date; the admin shares the invite manually.
    const res = await prisma.userInvitation.updateMany({
      where: { id: invitationId, tenantId: actor.tenantId, status: "PENDING" },
      data: { sentAt: new Date(), expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000), ...stampUpdate(actor) },
    });
    if (!res.count) return { success: false, error: "Invitation not found or no longer pending." };
    await audit(actor, "RENEW", "UserInvitation", invitationId, { emailed: false });
    revalidatePath("/dashboard/administration/users/invitations");
    return { success: true };
  } catch (error) {
    console.error("resendInvitation error:", error);
    return { success: false, error: "Failed to renew invitation." };
  }
}

// =====================================
// ACCESS REQUESTS
// =====================================
export async function getAccessRequests() {
  const tenantId = await requireTenantId();
  return await prisma.accessRequest.findMany({
    where: { tenantId },
    include: { user: { select: { email: true, tenantUsers: { where: { tenantId }, include: { role: true } } } } },
    orderBy: { createdAt: "desc" }
  });
}

async function resolveRequest(requestId: string, status: "APPROVED" | "REJECTED") {
  try {
    const gate = await adminActor();
    if (gate.error) return { success: false, error: gate.error };
    const actor = gate.actor!;
    const res = await prisma.accessRequest.updateMany({
      where: { id: requestId, tenantId: actor.tenantId, status: "PENDING" },
      data: { status, resolvedAt: new Date(), ...stampUpdate(actor) },
    });
    if (!res.count) return { success: false, error: "Request not found or already resolved." };
    await audit(actor, status === "APPROVED" ? "APPROVE" : "REJECT", "AccessRequest", requestId);
    revalidatePath("/dashboard/administration/users/requests");
    return { success: true };
  } catch (error) {
    console.error("resolveRequest error:", error);
    return { success: false, error: "Failed to update request." };
  }
}

export async function approveRequest(requestId: string) {
  return resolveRequest(requestId, "APPROVED");
}

export async function rejectRequest(requestId: string) {
  return resolveRequest(requestId, "REJECTED");
}

// =====================================
// ACTIVITY LOGS
// =====================================
export async function getActivityLogs() {
  const tenantId = await requireTenantId();
  return await prisma.auditLog.findMany({
    where: { tenantId },
    include: { user: { select: { id: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100
  });
}
