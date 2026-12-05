import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getApiCatalog } from "@/lib/api/registry";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    ok: true,
    ...getApiCatalog(),
  });
}
