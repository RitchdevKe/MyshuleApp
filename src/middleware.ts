import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify, SignJWT } from "jose";
import { getPortalFromHost, getPortalHomePath } from "@/lib/portal";

// Production must set its own JWT_SECRET: without one, sessions are neither issued nor accepted (fails closed).
// The dev-only key below is public and is never used in production.
const secretKey =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
    ? process.env.JWT_SECRET
    : process.env.NODE_ENV === "production"
      ? null
      : "dev-only-insecure-jwt-key-not-for-production";
const encodedKey = new TextEncoder().encode(secretKey || "");

function redirectToLogin(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", request.url));
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  return res;
}

/** Refresh "last seen" at most once a minute so the idle timeout slides with activity. */
const SEEN_REFRESH_SECONDS = 60;

async function refreshedToken(payload: Record<string, unknown>, now: number) {
  const { iat, exp, ...rest } = payload as { iat?: number; exp?: number } & Record<string, unknown>;
  const jwt = new SignJWT({ ...rest, seen: now }).setProtectedHeader({ alg: "HS256" });
  if (iat) jwt.setIssuedAt(iat);
  else jwt.setIssuedAt();
  // Keep the original absolute expiry: activity never extends a session past its 24h.
  jwt.setExpirationTime(exp ?? now + 60 * 60 * 24);
  return { token: await jwt.sign(encodedKey), maxAge: Math.max(0, (exp ?? now + 86400) - now) };
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = request.headers.get("host");
  const portal = getPortalFromHost(host);

  // Allow login pages through without session
  if (
    pathname === "/login" ||
    pathname === "/login/parent" ||
    pathname === "/login/student"
  ) {
    return NextResponse.next();
  }

  // Root landing route per portal host
  if (pathname === "/") {
    return NextResponse.redirect(new URL(getPortalHomePath(portal), request.url));
  }

  // Cross-portal isolation on dedicated subdomains
  if (portal === "parent" && (pathname.startsWith("/dashboard") || pathname.startsWith("/student-portal"))) {
    return NextResponse.redirect(new URL("/parent-portal/home", request.url));
  }
  if (portal === "student" && (pathname.startsWith("/dashboard") || pathname.startsWith("/parent-portal"))) {
    return NextResponse.redirect(new URL("/student-portal/home", request.url));
  }

  const isProtectedPortal =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/parent-portal") ||
    pathname.startsWith("/student-portal");

  if (isProtectedPortal) {
    const sessionCookie = request.cookies.get("myshule_session");
    if (!sessionCookie?.value) {
      return redirectToLogin(request);
    }

    try {
      if (!secretKey) throw new Error("JWT_SECRET not set");
      const { payload } = await jwtVerify(sessionCookie.value, encodedKey, {
        algorithms: ["HS256"],
      });

      const roleUpper = String(payload.roleName || "").toUpperCase();

      // School idle timeout (Administration > Security > Policies), carried in the token at sign-in
      const now = Math.floor(Date.now() / 1000);
      const idleMinutes = typeof payload.idle === "number" ? payload.idle : null;
      const seen = typeof payload.seen === "number" ? payload.seen : now;
      if (idleMinutes && now - seen > idleMinutes * 60) {
        const res = NextResponse.redirect(new URL("/login?reason=idle", request.url));
        res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
        res.cookies.delete("myshule_session");
        return res;
      }
      const refresh = idleMinutes && now - seen >= SEEN_REFRESH_SECONDS ? await refreshedToken(payload, now) : null;
      const withRefresh = (res: NextResponse) => {
        if (refresh) {
          res.cookies.set("myshule_session", refresh.token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: refresh.maxAge,
            path: "/",
          });
        }
        return res;
      };

      // Block Parents & Students from /dashboard
      if (pathname.startsWith("/dashboard")) {
        if (roleUpper === "PARENT") {
          return NextResponse.redirect(new URL("/parent-portal/home", request.url));
        }
        if (roleUpper === "STUDENT") {
          return NextResponse.redirect(new URL("/student-portal/home", request.url));
        }
        if (roleUpper === "TEACHER") {
          const allowedPrefixes = [
            "/dashboard",
            "/dashboard/student-life",
            "/dashboard/reports/academic",
          ];
          if (pathname === "/dashboard") return withRefresh(NextResponse.next());
          const isAllowed = allowedPrefixes.some((prefix) => pathname.startsWith(prefix));
          if (!isAllowed) {
            return NextResponse.redirect(new URL("/dashboard", request.url));
          }
        }
      }

      // Prevent students from entering parent-portal and vice versa
      if (pathname.startsWith("/parent-portal") && roleUpper === "STUDENT") {
        return NextResponse.redirect(new URL("/student-portal/home", request.url));
      }
      if (pathname.startsWith("/student-portal") && roleUpper === "PARENT") {
        return NextResponse.redirect(new URL("/parent-portal/home", request.url));
      }

      const res = NextResponse.next();
      res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
      return withRefresh(res);
    } catch {
      const res = redirectToLogin(request);
      res.cookies.delete("myshule_session");
      return res;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
