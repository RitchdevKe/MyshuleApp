import { NextRequest, NextResponse } from "next/server";

const EXPIRED_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 0,
  expires: new Date(0),
};

export async function POST() {
  const response = NextResponse.json(
    { success: true },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
  response.cookies.set("myshule_session", "", EXPIRED_COOKIE_OPTIONS);
  return response;
}

export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/login", request.url), {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
  response.cookies.set("myshule_session", "", EXPIRED_COOKIE_OPTIONS);
  return response;
}
