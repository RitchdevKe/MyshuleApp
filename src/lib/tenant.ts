import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

/**
 * Returns the tenant ID of the signed-in user (from the session cookie).
 * Redirects to /login when there is no valid session, so tenant data is never
 * read or written without knowing whose school it belongs to.
 */
export async function requireTenantId(): Promise<string> {
  const session = await getSession();
  if (!session?.tenantId) redirect("/login");
  return session.tenantId;
}
