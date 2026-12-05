"use client";

import { formatTextForSpeech } from "@/lib/ai/speech";

/**
 * Normalizes only obvious "MyShule" wake-word mishearings from browser STT fallback.
 * Never alters typed user text or personal student names like Grace or Peace.
 */
export function normalizeWakeWord(transcript: string): string {
  return transcript.replace(/\b(my shoe lay|my shoe|my shul|my shell|my school)\b/gi, "MyShule");
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

export class VoicePlaybackController {
  private currentAudio: HTMLAudioElement | null = null;
  private currentObjectUrl: string | null = null;
  private abortController: AbortController | null = null;
  private utteranceQueueCancelled = false;

  stop() {
    this.utteranceQueueCancelled = true;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.src = "";
      this.currentAudio = null;
    }
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  async speak(
    rawText: string,
    opts?: {
      onStart?: () => void;
      onEnd?: () => void;
    }
  ) {
    this.stop();
    const spoken = formatTextForSpeech(rawText);
    if (!spoken) {
      opts?.onEnd?.();
      return;
    }

    this.utteranceQueueCancelled = false;
    const controller = new AbortController();
    this.abortController = controller;

    try {
      const res = await fetch("/api/ai/voice/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: spoken }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`TTS endpoint failed (${res.status})`);
      }

      const blob = await res.blob();
      if (this.utteranceQueueCancelled || controller.signal.aborted) {
        opts?.onEnd?.();
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      this.currentObjectUrl = objectUrl;
      const audio = new Audio(objectUrl);
      this.currentAudio = audio;

      audio.onplay = () => opts?.onStart?.();
      audio.onended = () => {
        if (this.currentObjectUrl === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          this.currentObjectUrl = null;
        }
        this.currentAudio = null;
        opts?.onEnd?.();
      };
      audio.onerror = () => {
        if (this.currentObjectUrl === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          this.currentObjectUrl = null;
        }
        this.currentAudio = null;
        this.speakChunkedFallback(spoken, opts);
      };

      await audio.play();
    } catch (err: any) {
      if (err?.name === "AbortError" || this.utteranceQueueCancelled) {
        opts?.onEnd?.();
        return;
      }
      this.speakChunkedFallback(spoken, opts);
    }
  }

  /**
   * Sentence-chunked Web Speech API fallback to avoid Chromium's ~15-second cut-off bug.
   */
  private speakChunkedFallback(
    spoken: string,
    opts?: { onStart?: () => void; onEnd?: () => void }
  ) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      opts?.onEnd?.();
      return;
    }

    window.speechSynthesis.cancel();
    const sentences = spoken.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) || [spoken];
    const voices = window.speechSynthesis.getVoices();
    const femaleNames = [
      "samantha",
      "victoria",
      "karen",
      "moira",
      "tessa",
      "zira",
      "google uk english female",
      "google us english",
      "female",
    ];
    const preferredVoice = voices.find((v) =>
      femaleNames.some((name) => v.name.toLowerCase().includes(name))
    );

    let index = 0;
    const speakNext = () => {
      if (this.utteranceQueueCancelled || index >= sentences.length) {
        opts?.onEnd?.();
        return;
      }
      const chunk = sentences[index++];
      const u = new SpeechSynthesisUtterance(chunk);
      if (preferredVoice) u.voice = preferredVoice;
      u.rate = 1.02;
      if (index === 1) {
        u.onstart = () => opts?.onStart?.();
      }
      u.onend = () => speakNext();
      u.onerror = () => opts?.onEnd?.();
      window.speechSynthesis.speak(u);
    };

    speakNext();
  }
}
