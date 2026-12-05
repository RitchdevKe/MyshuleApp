import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { getDailyBriefData } from "@/lib/api/modules/dashboard";

export async function GET() {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ success: false, error: "GEMINI_API_KEY is not set" }, { status: 500 });
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: process.env.GEMINI_CHAT_MODEL || "gemini-3-flash-preview",
    });

    const tenants = await prisma.tenant.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true },
    });

    for (const tenant of tenants) {
      const briefData = await getDailyBriefData(
        { tenantId: tenant.id, userId: "system-cron", level: "ALL" },
        {}
      );

      const prompt = `You are the MyShule AI Analyst for ${tenant.name}.
Generate a concise, actionable "Morning Brief" for the school principal using ONLY the real live data below (use KES for currency, never invent metrics).

Include these sections in clean markdown:
- **Executive Snapshot**
- **Attendance & Student Welfare** (include clinic visits / sick reasons & open discipline if any)
- **Finance & Fee Collections** (collected today, collection rate, top arrears)
- **Priority Actions Today** (2-3 concrete actions directly tied to the numbers/alerts below)

LIVE SCHOOL DATA:
${JSON.stringify(briefData, null, 2)}`;

      const result = await model.generateContent(prompt);
      const briefContent = result.response.text();

      await prisma.aiDailyBrief.create({
        data: {
          tenantId: tenant.id,
          content: briefContent,
        },
      });
    }

    return NextResponse.json({
      success: true,
      message: `Generated real-data daily briefs for ${tenants.length} active tenant(s).`,
    });
  } catch (error: any) {
    console.error("Error generating insights:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
