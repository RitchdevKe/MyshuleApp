import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { cache } from "react";
import prisma from "@/lib/prisma";

interface SessionPayload {
  userId: string;
  tenantId: string;
  roleId: string;
  roleName: string;
  branchId?: string | null;
  /** School's idle timeout in minutes, when it has one (checked in middleware). */
  idle?: number | null;
  /** Last activity, seconds since epoch (refreshed by middleware). */
  seen?: number;
  iat?: number;
  exp?: number;
}

// Production must set its own JWT_SECRET: without one, sessions are neither issued nor accepted (fails closed).
// The dev-only key below is public and is never used in production.
const secretKey =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
    ? process.env.JWT_SECRET
    : process.env.NODE_ENV === "production"
      ? null
      : "dev-only-insecure-jwt-key-not-for-production";
const encodedKey = new TextEncoder().encode(secretKey || "");

export async function signToken(payload: SessionPayload) {
  if (!secretKey) throw new Error("JWT_SECRET is not set (at least 32 characters); refusing to issue sessions.");
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(encodedKey);
}

export async function verifyToken(token: string): Promise<SessionPayload | null> {
  if (!secretKey) return null;
  try {
    const { payload } = await jwtVerify(token, encodedKey, {
      algorithms: ["HS256"],
    });
    return payload as unknown as SessionPayload;
  } catch (error) {
    return null;
  }
}

/** Once per request: is this account still allowed in (not suspended/locked, still a member of the school)? */
const accountStillActive = cache(async (userId: string, tenantId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { status: true, tenantUsers: { where: { tenantId }, select: { id: true } } },
  });
  return !!user && user.status === "ACTIVE" && user.tenantUsers.length > 0;
});

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get("myshule_session")?.value;
  if (!sessionToken) return null;
  const session = await verifyToken(sessionToken);
  if (!session?.userId || !session.tenantId) return null;
  // A suspended or removed account loses access straight away, not when its 24h token expires.
  if (!(await accountStillActive(session.userId, session.tenantId))) return null;
  return session;
}
