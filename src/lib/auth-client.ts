"use client";

/**
 * Clears the session cookie via the logout API and triggers a full hard redirect
 * so stale client-side router/RSC state cannot persist.
 */
export async function performLogout(redirectTo = "/login"): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    });
  } catch (err) {
    console.error("Logout request error:", err);
  }

  if (typeof window !== "undefined") {
    window.location.replace(redirectTo);
  }
}
