import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import type { Department, Prisma } from "@prisma/client";

/**
 * Data ownership standard (server-only helpers; import from server actions, never from client code).
 *
 * Every record must be traceable to:
 *   - the school          -> tenantId
 *   - the user who made it -> createdById (User.id)
 *   - who last changed it  -> updatedById (User.id)
 *   - the department       -> department (the creator's Staff.department at the time)
 * and every create / update / delete writes an AuditLog row saying who did what to which record.
 *
 * Usage in a server action:
 *   const actor = await getActor();
 *   const row = await prisma.thing.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
 *   await audit(actor, "CREATE", "Thing", row.id, { title: row.title });
 *
 *   await prisma.thing.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
 *   await audit(actor, "UPDATE", "Thing", id, { changed: Object.keys(fields) });
 */
export type Actor = {
  tenantId: string;
  userId: string;
  department: Department | null;
  /** Display name: the staff member's name, else the user's email. */
  name: string;
};

/** The signed-in user acting on this request. Redirects to /login when there is no session. */
export async function getActor(): Promise<Actor> {
  const session = await getSession();
  if (!session?.tenantId || !session.userId) redirect("/login");
  const [staff, user] = await Promise.all([
    prisma.staff.findFirst({
      where: { tenantId: session.tenantId, userId: session.userId },
      select: { firstName: true, lastName: true, department: true },
    }),
    prisma.user.findUnique({ where: { id: session.userId }, select: { email: true } }),
  ]);
  return {
    tenantId: session.tenantId,
    userId: session.userId,
    department: staff?.department ?? null,
    name: staff ? `${staff.firstName} ${staff.lastName}` : user?.email ?? "Unknown user",
  };
}

/** Ownership fields for a new record. */
export function stampCreate(actor: Actor) {
  return { createdById: actor.userId, updatedById: actor.userId, department: actor.department };
}

/** Ownership fields for an edit. */
export function stampUpdate(actor: Actor) {
  return { updatedById: actor.userId };
}

export type AuditAction = "CREATE" | "UPDATE" | "DELETE" | "ARCHIVE" | "RESTORE" | "APPROVE" | "REJECT" | (string & {});

/**
 * Records who did what to which record. Never throws: a failed audit write is logged
 * but must not undo or block the user's action.
 */
export async function audit(actor: Actor, action: AuditAction, entityName: string, entityId: string | null, details?: Prisma.InputJsonValue) {
  try {
    await prisma.auditLog.create({
      data: {
        tenantId: actor.tenantId,
        userId: actor.userId,
        action,
        entityName,
        entityId,
        department: actor.department,
        details: details ?? undefined,
      },
    });
  } catch (error) {
    console.error("audit write failed:", action, entityName, entityId, error);
  }
}

/** Resolves createdById/updatedById values to display names for tables ("Added by ..."). */
export async function userNames(tenantId: string, userIds: (string | null | undefined)[]) {
  const ids = Array.from(new Set(userIds.filter((x): x is string => !!x)));
  const names = new Map<string, string>();
  if (!ids.length) return names;
  const [users, staff] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true } }),
    prisma.staff.findMany({ where: { tenantId, userId: { in: ids } }, select: { userId: true, firstName: true, lastName: true } }),
  ]);
  users.forEach((u) => names.set(u.id, u.email));
  staff.forEach((s) => names.set(s.userId, `${s.firstName} ${s.lastName}`));
  return names;
}
