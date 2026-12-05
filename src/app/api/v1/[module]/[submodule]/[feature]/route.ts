import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { executeRegistryEndpoint } from "@/lib/api/registry";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ module: string; submodule: string; feature: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { module, submodule, feature } = await context.params;
  const searchParams = Object.fromEntries(req.nextUrl.searchParams.entries());
  const startedAt = Date.now();

  try {
    const result = await executeRegistryEndpoint(module, submodule, feature, searchParams, {
      tenantId: session.tenantId,
      userId: session.userId,
      roleName: session.roleName,
      level: searchParams.level,
    });

    if (!result) {
      return NextResponse.json(
        {
          error: `Unknown endpoint ${module}/${submodule}/${feature}. See GET /api/v1/catalog.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      level: result.level,
      module: result.spec.module,
      submodule: result.spec.submodule,
      feature: result.spec.feature,
      latencyMs: Date.now() - startedAt,
      data: result.data,
    });
  } catch (error: any) {
    console.error(`API v1 [${module}/${submodule}/${feature}] error:`, error);
    return NextResponse.json(
      { error: error?.message || "Failed to query school data" },
      { status: 500 }
    );
  }
}
