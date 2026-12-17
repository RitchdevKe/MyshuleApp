"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";
import { stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireAdminActor, errorMessage } from "@/app/dashboard/administration/security/_lib/admin";

type Result = { success: boolean; error?: string };

// Config rows used by Security pages live in SecurityPolicy too; keep them out of the policy list.
const CONFIG_SCOPES = ["TenantConfig", "IP_RANGE", "PrivacyConfig"];

// --- Roles ---

/** This school's roles plus global (system) roles, with user counts in this school. Global roles are read-only here. */
export async function getRolesWithCounts() {
  const tenantId = await requireTenantId();
  const roles = await prisma.role.findMany({
    where: { OR: [{ tenantId }, { tenantId: null }] },
    orderBy: { name: "asc" },
    include: { _count: { select: { permissions: true } } },
  });
  const counts = await prisma.tenantUser.groupBy({ by: ["roleId"], where: { tenantId }, _count: { _all: true } });
  const byRole = new Map(counts.map((c) => [c.roleId, c._count._all]));
  return roles.map((r) => ({
    id: r.id,
    name: r.name,
    isSystem: r.tenantId === null,
    permissionCount: r._count.permissions,
    userCount: byRole.get(r.id) ?? 0,
  }));
}

function cleanRoleName(name: string) {
  return String(name ?? "").trim().replace(/\s+/g, " ");
}

export async function createSchoolRole(name: string): Promise<Result & { role?: { id: string; name: string } }> {
  try {
    const actor = await requireAdminActor();
    const clean = cleanRoleName(name);
    if (clean.length < 2 || clean.length > 60) return { success: false, error: "Role name must be 2-60 characters." };
    const dup = await prisma.role.findFirst({
      where: { name: { equals: clean, mode: "insensitive" }, OR: [{ tenantId: actor.tenantId }, { tenantId: null }] },
    });
    if (dup) return { success: false, error: `A role called "${dup.name}" already exists.` };
    const role = await prisma.role.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), name: clean } });
    await audit(actor, "CREATE", "Role", role.id, { name: clean });
    return { success: true, role: { id: role.id, name: role.name } };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not create the role.") };
  }
}

export async function renameSchoolRole(id: string, name: string): Promise<Result> {
  try {
    const actor = await requireAdminActor();
    const clean = cleanRoleName(name);
    if (clean.length < 2 || clean.length > 60) return { success: false, error: "Role name must be 2-60 characters." };
    const role = await prisma.role.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!role) return { success: false, error: "Role not found, or it is a system role that cannot be renamed." };
    const dup = await prisma.role.findFirst({
      where: { id: { not: id }, name: { equals: clean, mode: "insensitive" }, OR: [{ tenantId: actor.tenantId }, { tenantId: null }] },
    });
    if (dup) return { success: false, error: `A role called "${dup.name}" already exists.` };
    await prisma.role.updateMany({ where: { id, tenantId: actor.tenantId }, data: { name: clean, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "Role", id, { from: role.name, to: clean });
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not rename the role.") };
  }
}

export async function deleteSchoolRole(id: string): Promise<Result> {
  try {
    const actor = await requireAdminActor();
    const session = await getSession();
    const role = await prisma.role.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!role) return { success: false, error: "Role not found, or it is a system role that cannot be deleted." };
    if (session?.roleId === id) return { success: false, error: "You cannot delete your own role." };
    const [users, invites] = await Promise.all([
      prisma.tenantUser.count({ where: { roleId: id } }),
      prisma.userInvitation.count({ where: { roleId: id } }),
    ]);
    if (users > 0) return { success: false, error: `${users} user(s) still have this role. Move them to another role first.` };
    if (invites > 0) return { success: false, error: `${invites} invitation(s) use this role. Revoke them first.` };
    await prisma.role.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Role", id, { name: role.name });
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not delete the role.") };
  }
}

// --- Permission matrix ---

export async function getMatrixData(roleId?: string) {
  const tenantId = await requireTenantId();
  const roles = await prisma.role.findMany({
    where: { OR: [{ tenantId }, { tenantId: null }] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, tenantId: true },
  });
  const modules = await prisma.systemModule.findMany({
    include: { permissions: { orderBy: { actionName: "asc" } } },
    orderBy: { name: "asc" },
  });
  const selected = roles.find((r) => r.id === roleId) ?? roles[0] ?? null;
  const granted = selected
    ? (await prisma.rolePermission.findMany({ where: { roleId: selected.id }, select: { permissionId: true } })).map((p) => p.permissionId)
    : [];
  return {
    roles: roles.map((r) => ({ id: r.id, name: r.name, isSystem: r.tenantId === null })),
    selectedRoleId: selected?.id ?? null,
    modules: modules.map((m) => ({ id: m.id, name: m.name, permissions: m.permissions.map((p) => ({ id: p.id, actionName: p.actionName })) })),
    granted,
  };
}

/** Grant or revoke one permission on one of this school's roles. System roles are shared by all schools and are read-only. */
export async function setRolePermission(roleId: string, permissionId: string, granted: boolean): Promise<Result> {
  try {
    const actor = await requireAdminActor();
    const session = await getSession();
    const role = await prisma.role.findFirst({ where: { id: roleId, tenantId: actor.tenantId } });
    if (!role) return { success: false, error: "System roles are shared by all schools and cannot be changed here. Create a school role instead." };
    if (session?.roleId === roleId && !granted) return { success: false, error: "You cannot remove permissions from your own role." };
    const perm = await prisma.permission.findUnique({ where: { id: permissionId }, select: { id: true, actionName: true } });
    if (!perm) return { success: false, error: "Permission not found." };
    if (granted) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        create: { roleId, permissionId },
        update: {},
      });
    } else {
      await prisma.rolePermission.deleteMany({ where: { roleId, permissionId } });
    }
    await prisma.role.updateMany({ where: { id: roleId, tenantId: actor.tenantId }, data: stampUpdate(actor) });
    await audit(actor, granted ? "GRANT_PERMISSION" : "REVOKE_PERMISSION", "RolePermission", roleId, { role: role.name, permission: perm.actionName });
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not save the permission.") };
  }
}

// --- Audit (roles & access changes in this school) ---

export async function getRoleAuditLogs() {
  const tenantId = await requireTenantId();
  return prisma.auditLog.findMany({
    where: { tenantId, entityName: { in: ["Role", "RolePermission", "SecurityPolicy", "AuthorizationRule", "TenantUser", "User", "UserInvitation", "UserGroup", "AccessRequest"] } },
    include: { user: { select: { email: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
}

// --- Policies ---

export async function getPolicies() {
  const tenantId = await requireTenantId();
  return prisma.securityPolicy.findMany({
    where: { tenantId, scope: { notIn: CONFIG_SCOPES } },
    orderBy: { createdAt: "desc" },
  });
}

export async function createPolicy(data: { name: string; description: string; scope: string }): Promise<Result> {
  try {
    const actor = await requireAdminActor();
    const name = String(data.name ?? "").trim();
    const scope = String(data.scope ?? "").trim();
    if (name.length < 3) return { success: false, error: "Policy name must be at least 3 characters." };
    if (!scope || CONFIG_SCOPES.includes(scope)) return { success: false, error: "Choose a valid scope." };
    const dup = await prisma.securityPolicy.findFirst({ where: { tenantId: actor.tenantId, name: { equals: name, mode: "insensitive" } } });
    if (dup) return { success: false, error: "A policy with this name already exists." };
    const row = await prisma.securityPolicy.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), name, description: String(data.description ?? "").trim() || null, scope, status: "Active" },
    });
    await audit(actor, "CREATE", "SecurityPolicy", row.id, { name, scope });
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not create the policy.") };
  }
}

export async function togglePolicyStatus(id: string, currentStatus: string): Promise<Result> {
  try {
    const actor = await requireAdminActor();
    const row = await prisma.securityPolicy.findFirst({ where: { id, tenantId: actor.tenantId, scope: { notIn: CONFIG_SCOPES } } });
    if (!row) return { success: false, error: "Policy not found." };
    const newStatus = row.status === "Active" ? "Inactive" : "Active";
    await prisma.securityPolicy.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: newStatus, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "SecurityPolicy", id, { name: row.name, status: newStatus });
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not update the policy.") };
  }
}

// --- Rules ---

export async function getRules() {
  const tenantId = await requireTenantId();
  return prisma.authorizationRule.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } });
}

export async function createRule(data: { action: string; trigger: string; approver: string }): Promise<Result> {
  try {
    const actor = await requireAdminActor();
    const action = String(data.action ?? "").trim();
    const trigger = String(data.trigger ?? "").trim();
    const approver = String(data.approver ?? "").trim();
    if (action.length < 3) return { success: false, error: "Describe the action (at least 3 characters)." };
    if (!trigger) return { success: false, error: "Enter the trigger condition." };
    if (!approver) return { success: false, error: "Choose who must approve." };
    const row = await prisma.authorizationRule.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), action, trigger, approver, status: "Active" },
    });
    await audit(actor, "CREATE", "AuthorizationRule", row.id, { action, trigger, approver });
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not create the rule.") };
  }
}

export async function toggleRuleStatus(id: string, currentStatus: string): Promise<Result> {
  try {
    const actor = await requireAdminActor();
    const row = await prisma.authorizationRule.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!row) return { success: false, error: "Rule not found." };
    const newStatus = row.status === "Active" ? "Inactive" : "Active";
    await prisma.authorizationRule.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: newStatus, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "AuthorizationRule", id, { action: row.action, status: newStatus });
    return { success: true };
  } catch (e) {
    return { success: false, error: errorMessage(e, "Could not update the rule.") };
  }
}
