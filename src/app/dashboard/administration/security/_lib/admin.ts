import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getActor, stampCreate, stampUpdate, audit, type Actor } from "@/lib/ownership";

/** Roles allowed to change roles, permissions and security settings. */
const ADMIN_ROLE = /admin|owner/i;

export class AdminError extends Error {}

/** The signed-in actor, only if they hold an admin role. Throws AdminError otherwise. */
export async function requireAdminActor(): Promise<Actor> {
  const session = await getSession();
  const actor = await getActor();
  if (!session || !ADMIN_ROLE.test(String(session.roleName || ""))) {
    throw new AdminError("Only a school administrator can change this.");
  }
  return actor;
}

export function errorMessage(e: unknown, fallback = "Something went wrong. Please try again.") {
  if (e instanceof AdminError) return e.message;
  console.error(e);
  return fallback;
}

/** Reads a tenant config value stored as a SecurityPolicy row (status = boolean, description = text). */
export async function readPolicy(tenantId: string, name: string) {
  return prisma.securityPolicy.findFirst({ where: { tenantId, name } });
}

/**
 * Creates or updates one tenant config SecurityPolicy row, stamped and audited.
 * Pass `status` for on/off values and `description` for text values.
 */
export async function writePolicy(
  actor: Actor,
  name: string,
  value: { status?: "Active" | "Inactive"; description?: string },
  scope = "TenantConfig",
) {
  const existing = await readPolicy(actor.tenantId, name);
  if (existing) {
    const changed =
      (value.status !== undefined && value.status !== existing.status) ||
      (value.description !== undefined && value.description !== (existing.description ?? ""));
    if (!changed) return;
    await prisma.securityPolicy.updateMany({
      where: { id: existing.id, tenantId: actor.tenantId },
      data: { ...value, ...stampUpdate(actor) },
    });
    await audit(actor, "UPDATE", "SecurityPolicy", existing.id, {
      name,
      from: { status: existing.status, value: existing.description },
      to: value,
    });
  } else {
    const row = await prisma.securityPolicy.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), name, scope, status: value.status ?? "Active", description: value.description },
    });
    await audit(actor, "CREATE", "SecurityPolicy", row.id, { name, to: value });
  }
}
