import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { getPortalFromHost, getPortalHomePath } from "@/lib/portal";

const secretKey = process.env.JWT_SECRET || "fallback-super-secret-key-change-in-prod";
const encodedKey = new TextEncoder().encode(secretKey);

function redirectToLogin(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", request.url));
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  return res;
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
      const { payload } = await jwtVerify(sessionCookie.value, encodedKey, {
        algorithms: ["HS256"],
      });

      const roleUpper = String(payload.roleName || "").toUpperCase();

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
          if (pathname === "/dashboard") return NextResponse.next();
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
      return res;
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
