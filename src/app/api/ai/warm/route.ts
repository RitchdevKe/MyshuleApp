import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { normalizeLevel } from "@/lib/api/context";
import { getDailyBriefData, getDashboardOverview } from "@/lib/api/modules/dashboard";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let schoolLevel: string | undefined;
    try {
      const body = await req.json();
      schoolLevel = body?.schoolLevel || body?.level;
    } catch {
      // Optional JSON body
    }

    const level = normalizeLevel(schoolLevel || "ALL");
    const ctx = {
      tenantId: session.tenantId,
      userId: session.userId,
      roleName: session.roleName,
      level,
    };

    // Fire background cache warm-up without blocking HTTP response
    Promise.all([
      getDashboardOverview(ctx, {}),
      getDailyBriefData(ctx, {}),
    ]).catch((err) => {
      console.error("AI warm-up background error:", err?.message || err);
    });

    return NextResponse.json({ warmed: true, level });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to warm AI cache" },
      { status: 500 }
    );
  }
}
