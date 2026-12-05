"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { normalizeWakeWord, pickSupportedAudioMimeType } from "@/lib/ai/voice-client";

export type VoiceRecorderState = "idle" | "recording" | "transcribing";

export function useVoiceRecorder(options: {
  onTranscript: (text: string) => void;
  onInterim?: (text: string) => void;
  onBeforeStart?: () => void;
}) {
  const [voiceState, setVoiceState] = useState<VoiceRecorderState>("idle");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recognitionRef = useRef<any>(null);

  const onTranscriptRef = useRef(options.onTranscript);
  const onInterimRef = useRef(options.onInterim);
  const onBeforeStartRef = useRef(options.onBeforeStart);
  onTranscriptRef.current = options.onTranscript;
  onInterimRef.current = options.onInterim;
  onBeforeStartRef.current = options.onBeforeStart;

  const cleanupStream = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setElapsedSeconds(0);
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore cleanup error
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
      cleanupStream();
    };
  }, [cleanupStream]);

  const startWebSpeechFallback = useCallback(() => {
    const SR =
      typeof window !== "undefined" &&
      ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
    if (!SR) {
      setVoiceError("Voice input is unavailable. Allow microphone access or use Chrome/Edge.");
      setVoiceState("idle");
      return;
    }

    try {
      const recognition = new SR();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = "en-KE";

      let finalText = "";
      recognition.onresult = (event: any) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalText += ` ${piece}`;
          } else {
            interim += piece;
          }
        }
        const live = normalizeWakeWord((finalText || interim).trim());
        if (live) onInterimRef.current?.(live);
      };

      recognition.onerror = (ev: any) => {
        setVoiceState("idle");
        if (ev?.error === "not-allowed" || ev?.error === "service-not-allowed") {
          setVoiceError("Microphone permission denied. Please enable mic access in your browser.");
        } else if (ev?.error === "no-speech") {
          setVoiceError("No speech detected. Try speaking closer to the microphone.");
        } else {
          setVoiceError(`Voice recognition error: ${ev?.error || "unknown"}`);
        }
      };

      recognition.onend = () => {
        setVoiceState("idle");
        const clean = normalizeWakeWord(finalText.trim());
        if (clean && !cancelledRef.current) {
          onTranscriptRef.current(clean);
        }
      };

      recognitionRef.current = recognition;
      cancelledRef.current = false;
      setVoiceError(null);
      setVoiceState("recording");
      recognition.start();
    } catch {
      setVoiceError("Could not start microphone. Please check browser permissions.");
      setVoiceState("idle");
    }
  }, []);

  const startRecording = useCallback(async () => {
    onBeforeStartRef.current?.();
    setVoiceError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      startWebSpeechFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      mediaStreamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const recordedMime = recorder.mimeType || mimeType || "audio/webm";
        const chunks = [...chunksRef.current];
        chunksRef.current = [];
        cleanupStream();

        if (cancelledRef.current) {
          setVoiceState("idle");
          return;
        }

        const audioBlob = new Blob(chunks, { type: recordedMime });
        if (audioBlob.size < 400) {
          setVoiceError("Recording was too short. Hold or speak clearly then tap to send.");
          setVoiceState("idle");
          return;
        }

        setVoiceState("transcribing");
        try {
          const formData = new FormData();
          formData.append("audio", audioBlob, "voice.webm");
          formData.append("mimeType", recordedMime);

          const res = await fetch("/api/ai/voice/transcribe", {
            method: "POST",
            body: formData,
          });
          const data = await res.json();

          if (!res.ok || !data.transcript) {
            throw new Error(data.error || "Could not transcribe audio.");
          }

          setVoiceState("idle");
          onTranscriptRef.current(data.transcript);
        } catch (err: any) {
          setVoiceError(err?.message || "Transcription failed. Please try again.");
          setVoiceState("idle");
        }
      };

      recorder.start(250);
      setVoiceState("recording");
      setElapsedSeconds(0);
      timerRef.current = setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      cleanupStream();
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setVoiceError("Microphone permission denied. Please allow mic access in site settings.");
        setVoiceState("idle");
      } else {
        startWebSpeechFallback();
      }
    }
  }, [cleanupStream, startWebSpeechFallback]);

  const stopAndSend = useCallback(() => {
    cancelledRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        setVoiceState("idle");
      }
    }
  }, []);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else if (recognitionRef.current) {
      try {
        recognitionRef.current.abort?.();
        recognitionRef.current.stop?.();
      } catch {
        // ignore
      }
      setVoiceState("idle");
    } else {
      cleanupStream();
      setVoiceState("idle");
    }
  }, [cleanupStream]);

  const toggleRecording = useCallback(() => {
    if (voiceState === "recording") {
      stopAndSend();
    } else if (voiceState === "idle") {
      startRecording();
    }
  }, [startRecording, stopAndSend, voiceState]);

  return {
    voiceState,
    voiceError,
    setVoiceError,
    elapsedSeconds,
    toggleRecording,
    cancelRecording,
  };
}
