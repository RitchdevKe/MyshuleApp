import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { executeModuleSummary } from "@/lib/api/registry";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ module: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { module } = await context.params;
  const searchParams = Object.fromEntries(req.nextUrl.searchParams.entries());
  const startedAt = Date.now();

  try {
    const result = await executeModuleSummary(module, searchParams, {
      tenantId: session.tenantId,
      userId: session.userId,
      roleName: session.roleName,
      level: searchParams.level,
    });

    if (!result) {
      return NextResponse.json(
        { error: `Unknown module "${module}". See GET /api/v1/catalog.` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      latencyMs: Date.now() - startedAt,
      ...result,
    });
  } catch (error: any) {
    console.error(`API v1 module [${module}] error:`, error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch module data" },
      { status: 500 }
    );
  }
}
