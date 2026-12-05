import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { formatTextForSpeech } from "@/lib/ai/speech";

const TTS_MODEL = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";

/**
 * Wraps raw 16-bit mono PCM audio in a standard 44-byte RIFF/WAV header if needed.
 */
function wrapPcmAsWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Please log in first." }, { status: 401 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 });
    }

    const body = await req.json();
    const rawText = typeof body.text === "string" ? body.text : "";
    const voiceName = typeof body.voiceName === "string" && body.voiceName ? body.voiceName : "Aoede";

    const spokenText = formatTextForSpeech(rawText, 1500);
    if (!spokenText) {
      return NextResponse.json({ error: "Text is required" }, { status: 400 });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${apiKey}`;
    const geminiRes = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: spokenText }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      }),
    });

    const data = await geminiRes.json();
    if (!geminiRes.ok) {
      console.error("Gemini TTS error:", data?.error);
      return NextResponse.json(
        { error: data?.error?.message || "TTS generation failed" },
        { status: 502 }
      );
    }

    const inlineData = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inlineData?.data) {
      return NextResponse.json({ error: "No audio returned by TTS model" }, { status: 502 });
    }

    const rawBytes = Buffer.from(inlineData.data, "base64");
    const mimeType: string = inlineData.mimeType || "audio/wav";

    let outBytes: Buffer = rawBytes;
    let outMime = mimeType;

    if (mimeType.toLowerCase().includes("l16") || mimeType.toLowerCase().includes("pcm")) {
      const rateMatch = mimeType.match(/rate=(\d+)/i);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
      outBytes = wrapPcmAsWav(rawBytes, sampleRate);
      outMime = "audio/wav";
    }

    return new NextResponse(new Uint8Array(outBytes), {
      status: 200,
      headers: {
        "Content-Type": outMime,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    console.error("Voice Speak Error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to synthesize speech" },
      { status: 500 }
    );
  }
}
