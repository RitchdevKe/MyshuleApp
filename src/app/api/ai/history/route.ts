import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const items = await prisma.aIAuditLog.findMany({
      where: {
        tenantId: session.tenantId,
        userId: session.userId,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        intent: true,
        prompt: true,
        response: true,
        toolUsed: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ items });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load AI history" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const deleteAll = searchParams.get("all") === "true";
    const id = searchParams.get("id")?.trim();

    if (deleteAll) {
      const result = await prisma.aIAuditLog.deleteMany({
        where: {
          tenantId: session.tenantId,
          userId: session.userId,
        },
      });
      return NextResponse.json({ deleted: result.count });
    }

    if (id) {
      const result = await prisma.aIAuditLog.deleteMany({
        where: {
          id,
          tenantId: session.tenantId,
          userId: session.userId,
        },
      });
      return NextResponse.json({ deleted: result.count });
    }

    return NextResponse.json(
      { error: "Provide either id=<auditId> or all=true" },
      { status: 400 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to delete AI history" },
      { status: 500 }
    );
  }
}
