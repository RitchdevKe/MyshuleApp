import crypto from "crypto";
import bcrypt from "bcryptjs";
import type { Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

export function splitName(full: string) {
  const parts = String(full || "").trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] || "", lastName: parts.slice(1).join(" ") };
}

/**
 * Finds the login account for a parent by email or phone (both are unique across the
 * platform, so a parent with children in two schools keeps one account), or creates one.
 * New accounts get an unguessable random password: the school issues a real one later
 * from Registration → Parents, so nobody can sign in with a known placeholder.
 */
export async function findOrCreateParentUser(db: Db, opts: { email?: string | null; phone: string }) {
  const email = String(opts.email || "").trim().toLowerCase() || null;
  const phone = String(opts.phone || "").trim();
  const or: Prisma.UserWhereInput[] = [{ phoneNumber: phone }];
  if (email) or.push({ email });
  const existing = await db.user.findFirst({ where: { OR: or } });
  if (existing) return existing;

  const passwordHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
  // Email is required on User; parents registered with only a phone get a non-routable address.
  const loginEmail = email || `parent.${phone.replace(/\D/g, "") || crypto.randomUUID()}@no-email.myshule.local`;
  return db.user.create({
    data: { email: loginEmail, phoneNumber: phone, passwordHash, status: "ACTIVE" },
  });
}

/** Parent profile for this tenant, matched by phone or login account; created if missing. */
export async function findOrCreateParent(
  db: Db,
  tenantId: string,
  opts: { name: string; phone: string; email?: string | null; address?: string | null },
) {
  const phone = String(opts.phone || "").trim();
  const byPhone = await db.parent.findFirst({ where: { tenantId, phonePrimary: phone } });
  if (byPhone) return byPhone;
  const user = await findOrCreateParentUser(db, { email: opts.email, phone });
  const byUser = await db.parent.findFirst({ where: { tenantId, userId: user.id } });
  if (byUser) return byUser;
  const { firstName, lastName } = splitName(opts.name);
  return db.parent.create({
    data: {
      tenantId,
      userId: user.id,
      firstName: firstName || "Parent",
      lastName: lastName || "-",
      phonePrimary: phone,
      residentialAddress: opts.address || null,
    },
  });
}
