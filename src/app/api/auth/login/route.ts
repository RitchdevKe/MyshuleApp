import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { signToken } from "@/lib/auth";
import { getPortalFromHost, getPortalHomePath, PortalType } from "@/lib/portal";

const NON_TENANT_SUBDOMAINS = new Set(["app", "parent", "student", "localhost", "127"]);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rawIdentifier = String(body.identifier || body.email || "").trim();
    const password = String(body.password || "");

    if (!rawIdentifier || !password) {
      return NextResponse.json({ error: "Credentials and password are required" }, { status: 400 });
    }

    const host = request.headers.get("host") || "";
    const hostPortal = getPortalFromHost(host);
    const requestedPortal: PortalType =
      body.portal === "parent" || body.portal === "student" || body.portal === "staff"
        ? body.portal
        : "staff";

    // Dedicated subdomains strictly enforce their own portal; localhost/staff hosts respect explicit portal
    const effectivePortal: PortalType = hostPortal !== "staff" ? hostPortal : requestedPortal;

    const userInclude = {
      tenantUsers: {
        include: {
          role: true,
          tenant: true,
        },
      },
      parents: { select: { id: true } },
      students: { select: { id: true } },
    };

    // 1. Find User by email (exact or lowercase)
    let user = await prisma.user.findUnique({
      where: { email: rawIdentifier.toLowerCase() },
      include: userInclude,
    });

    if (!user && rawIdentifier !== rawIdentifier.toLowerCase()) {
      user = await prisma.user.findUnique({
        where: { email: rawIdentifier },
        include: userInclude,
      });
    }

    // Allow Student Portal login via Admission Number
    if (!user && effectivePortal === "student") {
      const studentRecord = await prisma.student.findFirst({
        where: { admissionNumber: { equals: rawIdentifier, mode: "insensitive" } },
        include: { user: { include: userInclude } },
      });
      if (studentRecord?.user) {
        user = studentRecord.user;
      }
    }

    if (!user || user.status !== "ACTIVE") {
      return NextResponse.json({ error: "Invalid credentials or inactive account" }, { status: 401 });
    }

    // 2. Verify Password
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    // 3. Find Tenant Profile mapping based on Hostname
    const subdomain = host.split(":")[0].split(".")[0].toLowerCase();
    let tenantUser = !NON_TENANT_SUBDOMAINS.has(subdomain)
      ? user.tenantUsers.find((tu) => tu.tenant && tu.tenant.domainPrefix.toLowerCase() === subdomain)
      : undefined;

    if (!tenantUser) {
      tenantUser = user.tenantUsers[0];
    }

    if (!tenantUser) {
      return NextResponse.json({ error: "User is not assigned to any school" }, { status: 403 });
    }

    // 4. Enforce portal-to-role separation
    const roleUpper = tenantUser.role.name.toUpperCase();
    const isParentRole = roleUpper === "PARENT" || (user.parents.length > 0 && !["ADMIN", "SUPER_ADMIN", "PRINCIPAL", "TEACHER", "STAFF", "ACCOUNTANT"].some((r) => roleUpper.includes(r)));
    const isStudentRole = roleUpper === "STUDENT" || (user.students.length > 0 && !["ADMIN", "SUPER_ADMIN", "PRINCIPAL", "TEACHER", "STAFF", "ACCOUNTANT"].some((r) => roleUpper.includes(r)));

    if (effectivePortal === "staff") {
      if (roleUpper === "PARENT" || isParentRole) {
        return NextResponse.json(
          { error: "Parent accounts must sign in through the Parent Portal at parent.myshule.ke." },
          { status: 403 }
        );
      }
      if (roleUpper === "STUDENT" || isStudentRole) {
        return NextResponse.json(
          { error: "Student accounts must sign in through the Student Portal at student.myshule.ke." },
          { status: 403 }
        );
      }
    } else if (effectivePortal === "parent") {
      if (!(roleUpper === "PARENT" || user.parents.length > 0)) {
        return NextResponse.json(
          { error: "This portal is for parents and guardians only. Staff should sign in at app.myshule.ke." },
          { status: 403 }
        );
      }
    } else if (effectivePortal === "student") {
      if (!(roleUpper === "STUDENT" || user.students.length > 0)) {
        return NextResponse.json(
          { error: "This portal is for students only. Staff should sign in at app.myshule.ke and parents at parent.myshule.ke." },
          { status: 403 }
        );
      }
    }

    // 5. Generate Session Token
    const token = await signToken({
      userId: user.id,
      tenantId: tenantUser.tenantId,
      roleId: tenantUser.roleId,
      roleName: tenantUser.role.name,
      branchId: tenantUser.branchId,
    });

    // 6. Update lastLoginAt
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const redirectTo = getPortalHomePath(effectivePortal);

    // 7. Set HTTP-Only Cookie
    const response = NextResponse.json(
      { success: true, role: tenantUser.role.name, redirectTo },
      { status: 200 }
    );
    response.cookies.set("myshule_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24,
      path: "/",
    });

    return response;
  } catch (error: any) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
