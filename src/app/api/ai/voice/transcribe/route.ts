import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { getSession } from "@/lib/auth";

const TRANSCRIBE_MODELS = [
  process.env.GEMINI_STT_MODEL || "gemini-3.5-transcribe",
  "gemini-3.8-flash",
  "gemini-3-flash-preview",
  "gemini-3.7-flash",
].filter((m, idx, arr) => Boolean(m) && m !== "gemini-1.5-flash" && arr.indexOf(m) === idx);

const TRANSCRIBE_PROMPT = `Transcribe the spoken audio accurately in English for a Kenyan school management system called MyShule App.
Preserve personal student/staff names accurately (such as Grace, Peace, Faith, Kamau, Wanjiku, Ochieng, Amina).
Domain vocabulary that may appear: MyShule, school fees, fee balance, fee clearance, KES, attendance, present, absent, Grade, Form, Pre-Primary, Junior, Senior, stream, clinic, sick, admission number, term, daily brief, payroll, leave.
Return ONLY the exact transcribed text with proper punctuation and no extra commentary or labels.`;

export async function POST(req: NextRequest) {
  const startedAt = Date.now();

  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Please log in first." }, { status: 401 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 });
    }

    const formData = await req.formData();
    const audioEntry = formData.get("audio");

    if (!audioEntry || !(audioEntry instanceof Blob)) {
      return NextResponse.json({ error: "Audio file is required" }, { status: 400 });
    }

    if (audioEntry.size === 0) {
      return NextResponse.json({ error: "Recorded audio is empty" }, { status: 400 });
    }

    // Cap upload at 10MB for safety
    if (audioEntry.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "Audio recording is too large" }, { status: 413 });
    }

    const arrayBuffer = await audioEntry.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuffer).toString("base64");
    const rawMime = (formData.get("mimeType") as string) || audioEntry.type || "audio/webm";
    const mimeType = rawMime.split(";")[0].trim() || "audio/webm";

    const genAI = new GoogleGenerativeAI(apiKey);
    let transcript = "";
    let lastErr: any = null;

    for (const modelName of TRANSCRIBE_MODELS) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent([
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
          { text: TRANSCRIBE_PROMPT },
        ]);

        transcript = result.response.text()?.trim() || "";
        if (transcript) {
          lastErr = null;
          break;
        }
      } catch (err: any) {
        lastErr = err;
        console.error(`Voice transcribe error on model [${modelName}]:`, err?.message || err);
      }
    }

    if (!transcript) {
      return NextResponse.json(
        { error: lastErr?.message || "Could not hear clear speech. Please try speaking again." },
        { status: 422 }
      );
    }

    return NextResponse.json({
      transcript,
      latencyMs: Date.now() - startedAt,
    });
  } catch (error: any) {
    console.error("Voice Transcribe Error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to transcribe audio" },
      { status: 500 }
    );
  }
}
