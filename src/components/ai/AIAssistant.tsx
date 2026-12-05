"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Mic,
  Square,
  X,
  MessageSquare,
  Loader2,
  Volume2,
  VolumeX,
  Send,
  Sparkles,
  Plus,
  History,
  Trash2,
} from "lucide-react";
import { useSchoolLevel } from "@/contexts/SchoolLevelContext";
import { VoicePlaybackController } from "@/lib/ai/voice-client";
import { useVoiceRecorder } from "@/lib/ai/useVoiceRecorder";
import { useAIChatHistory, streamAIChat } from "@/lib/ai/useAIChatHistory";
import { FormattedAIText } from "./FormattedAIText";

const QUICK_PROMPTS = [
  "Give me today's daily brief",
  "How many students are present today?",
  "Which students have been sick lately and why?",
  "Show fee collection overview",
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatRelativeTime(ts: number): string {
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function AIAssistant() {
  const { schoolLevel } = useSchoolLevel();
  const [isOpen, setIsOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [statusText, setStatusText] = useState("Checking live school records…");
  const [input, setInput] = useState("");
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const {
    threads,
    activeThreadId,
    messages,
    startNewChat,
    selectChat,
    appendMessage,
    updateMessage,
    deleteMessagePair,
    deleteSingleMessage,
    deleteChat,
    clearAllChats,
  } = useAIChatHistory();

  const chatEndRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const playbackRef = useRef<VoicePlaybackController | null>(null);
  if (!playbackRef.current && typeof window !== "undefined") {
    playbackRef.current = new VoicePlaybackController();
  }

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Preload browser speechSynthesis voices for instant fallback
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }
    return () => {
      playbackRef.current?.stop();
      abortRef.current?.abort();
    };
  }, []);

  // Warm backend cache when panel opens or schoolLevel changes while open
  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/ai/warm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schoolLevel }),
    }).catch(() => {});
  }, [isOpen, schoolLevel]);

  // Close panel on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  const stopSpeech = useCallback(() => {
    playbackRef.current?.stop();
    setSpeakingMessageId(null);
  }, []);

  const cancelActiveRequest = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsLoading(false);
  }, []);

  const speakMessage = useCallback((msgId: string, textToSpeak: string) => {
    if (!playbackRef.current) return;
    playbackRef.current.speak(textToSpeak, {
      onStart: () => setSpeakingMessageId(msgId),
      onEnd: () => setSpeakingMessageId((cur) => (cur === msgId ? null : cur)),
    });
  }, []);

  const handleNewChat = useCallback(() => {
    cancelActiveRequest();
    stopSpeech();
    startNewChat();
    setShowHistory(false);
    setConfirmClearAll(false);
  }, [cancelActiveRequest, startNewChat, stopSpeech]);

  const handleSend = useCallback(
    async (rawText: string, opts?: { isVoice?: boolean }) => {
      const trimmed = rawText.trim();
      if (!trimmed || isLoading) return;

      stopSpeech();
      setShowHistory(false);

      const currentHistory = messagesRef.current;
      const now = Date.now();
      const userMsgId = `${now}-u`;
      const aiMsgId = `${now + 1}-a`;

      const threadId = appendMessage(
        {
          id: userMsgId,
          role: "user",
          text: trimmed,
          createdAt: now,
        },
        activeThreadId
      );

      appendMessage(
        {
          id: aiMsgId,
          role: "ai",
          text: "",
          createdAt: now + 1,
        },
        threadId
      );

      setInput("");
      setStatusText("Checking live school records…");
      setIsLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        let finalReply = "";
        let spokenReply = "";

        await streamAIChat(
          {
            prompt: trimmed,
            schoolLevel,
            isVoice: Boolean(opts?.isVoice),
            history: currentHistory.slice(-10).map((m) => ({
              role: m.role === "ai" ? "model" : "user",
              parts: [{ text: m.text }],
            })),
          },
          {
            onStatus: (nextStatus) => setStatusText(nextStatus),
            onDelta: (chunk) => {
              finalReply += chunk;
              updateMessage(threadId, aiMsgId, (prev) => ({
                ...prev,
                text: prev.text + chunk,
              }));
            },
            onDone: (payload) => {
              finalReply = payload.response || finalReply;
              spokenReply = payload.spokenText || finalReply;
              updateMessage(threadId, aiMsgId, (prev) => ({
                ...prev,
                text: finalReply,
                toolsUsed: Array.isArray(payload.toolsUsed) ? payload.toolsUsed : prev.toolsUsed,
                auditId: payload.auditId,
              }));
            },
          },
          controller.signal
        );

        if (voiceEnabled && (spokenReply || finalReply)) {
          speakMessage(aiMsgId, spokenReply || finalReply);
        }
      } catch (err: any) {
        if (err?.name === "AbortError") {
          updateMessage(threadId, aiMsgId, (prev) => ({
            ...prev,
            text: prev.text ? `${prev.text}\n\n_(Stopped)_` : "_Request stopped._",
          }));
        } else {
          updateMessage(threadId, aiMsgId, (prev) => ({
            ...prev,
            text: `Sorry, I couldn't process that. ${err?.message || "Please try again."}`,
          }));
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setIsLoading(false);
      }
    },
    [
      activeThreadId,
      appendMessage,
      isLoading,
      schoolLevel,
      speakMessage,
      stopSpeech,
      updateMessage,
      voiceEnabled,
    ]
  );

  const {
    voiceState,
    voiceError,
    setVoiceError,
    elapsedSeconds,
    toggleRecording,
    cancelRecording,
  } = useVoiceRecorder({
    onBeforeStart: stopSpeech,
    onInterim: (liveText) => setInput(liveText),
    onTranscript: (transcript) => handleSend(transcript, { isVoice: true }),
  });

  const handleToggleVoiceOutput = () => {
    if (voiceEnabled) {
      stopSpeech();
    }
    setVoiceEnabled(!voiceEnabled);
  };

  const nonEmptyThreads = threads.filter((t) => t.messages.length > 0);

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="w-8 h-8 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/20 transition-colors ml-2"
        title="MyShule AI"
      >
        <Mic className="w-4 h-4" />
      </button>
    );
  }

  return (
    <div className="relative ml-2" ref={panelRef}>
      <button
        onClick={() => {
          stopSpeech();
          setIsOpen(false);
        }}
        className="w-8 h-8 rounded-full flex items-center justify-center text-secondary-400 bg-white/20 transition-colors"
        title="Close MyShule"
      >
        <Mic className="w-4 h-4" />
      </button>

      {/* Fixed viewport anchoring prevents header siblings (Quick search) from overlapping */}
      <div className="fixed top-[68px] right-4 sm:right-6 w-[420px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-5.5rem)] bg-white border border-gray-200 shadow-2xl rounded-2xl flex flex-col z-[120] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
        {/* Header */}
        <div className="bg-primary-950 px-3.5 py-2.5 text-white flex justify-between items-center flex-shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="h-4 w-4 text-secondary-500 flex-shrink-0" />
            <span className="font-black text-xs tracking-widest uppercase">
              My<span className="text-secondary-500">Shule</span>
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-white/80 truncate">
              {schoolLevel}
            </span>
          </div>

          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={handleNewChat}
              className="h-7 px-2 rounded-lg flex items-center gap-1 text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white transition-colors"
              title="Open new chat"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>

            <button
              onClick={() => {
                setShowHistory((v) => !v);
                setConfirmClearAll(false);
              }}
              className={`h-7 px-2 rounded-lg flex items-center gap-1 text-[11px] font-semibold transition-colors ${
                showHistory
                  ? "bg-secondary-500 text-primary-950"
                  : "text-white/80 hover:text-white hover:bg-white/10"
              }`}
              title="Previous chats"
            >
              <History className="h-3.5 w-3.5" />
              {nonEmptyThreads.length > 0 && (
                <span className="text-[10px] leading-none">{nonEmptyThreads.length}</span>
              )}
            </button>

            <button
              onClick={handleToggleVoiceOutput}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              title={voiceEnabled ? "Mute voice replies" : "Enable voice replies"}
            >
              {voiceEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-red-300" />
              )}
            </button>

            <button
              onClick={() => {
                stopSpeech();
                setIsOpen(false);
              }}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              title="Close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Voice / Error Status Banner */}
        {(voiceState !== "idle" || voiceError) && (
          <div
            className={`px-3 py-1.5 text-[11px] flex items-center justify-between border-b ${
              voiceError
                ? "bg-red-50 border-red-200 text-red-700"
                : voiceState === "recording"
                ? "bg-rose-50 border-rose-200 text-rose-700"
                : "bg-amber-50 border-amber-200 text-amber-800"
            }`}
          >
            <span className="flex items-center gap-1.5 font-medium truncate">
              {voiceState === "recording" && (
                <>
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                  Listening ({formatDuration(elapsedSeconds)}) — tap stop to send
                </>
              )}
              {voiceState === "transcribing" && (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Transcribing audio…
                </>
              )}
              {voiceError && voiceState === "idle" && voiceError}
            </span>
            {voiceState === "recording" ? (
              <button
                onClick={cancelRecording}
                className="text-[10px] font-bold uppercase tracking-wider text-rose-700 hover:text-rose-900 ml-2"
              >
                Cancel
              </button>
            ) : voiceError ? (
              <button
                onClick={() => setVoiceError(null)}
                className="text-red-500 hover:text-red-700 ml-2"
                aria-label="Dismiss"
              >
                <X className="w-3 h-3" />
              </button>
            ) : null}
          </div>
        )}

        {/* History Drawer or Active Chat Area */}
        {showHistory ? (
          <div className="flex-1 p-3 overflow-y-auto min-h-[300px] max-h-[420px] bg-gray-50 flex flex-col gap-2">
            <div className="flex items-center justify-between pb-1.5 border-b border-gray-200">
              <span className="text-xs font-bold text-gray-700">Previous AI Requests</span>
              {nonEmptyThreads.length > 0 && (
                confirmClearAll ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        clearAllChats();
                        setConfirmClearAll(false);
                        setShowHistory(false);
                      }}
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-700"
                    >
                      Confirm Clear
                    </button>
                    <button
                      onClick={() => setConfirmClearAll(false)}
                      className="text-[10px] text-gray-500 hover:text-gray-700"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmClearAll(true)}
                    className="text-[11px] font-medium text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear all
                  </button>
                )
              )}
            </div>

            {nonEmptyThreads.length === 0 ? (
              <div className="my-auto text-center py-8 text-xs text-gray-400">
                No previous chats yet. Ask a question to start.
              </div>
            ) : (
              nonEmptyThreads.map((t) => {
                const isCurrent = t.id === activeThreadId;
                return (
                  <div
                    key={t.id}
                    className={`group flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-colors ${
                      isCurrent
                        ? "bg-primary-50/70 border-primary-200"
                        : "bg-white border-gray-200 hover:border-gray-300"
                    }`}
                  >
                    <button
                      onClick={() => {
                        selectChat(t.id);
                        setShowHistory(false);
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <p className="text-xs font-semibold text-gray-800 truncate">{t.title}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {formatRelativeTime(t.updatedAt)} · {Math.ceil(t.messages.length / 2)} request(s)
                      </p>
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteChat(t.id);
                      }}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      title="Delete chat"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="flex-1 p-3 overflow-y-auto min-h-[300px] max-h-[420px] bg-gray-50 flex flex-col gap-2.5">
            {messages.length === 0 ? (
              <div className="my-auto flex flex-col items-center text-center px-2">
                <div className="w-10 h-10 rounded-full bg-primary-950/10 flex items-center justify-center mb-2">
                  <Sparkles className="w-5 h-5 text-secondary-600" />
                </div>
                <p className="font-bold text-gray-800 text-xs mb-1">Hi! I&apos;m MyShule.</p>
                <p className="text-[11px] text-gray-500 leading-relaxed mb-3">
                  Ask me live questions by typing or voice across attendance, fees, clinic visits, grades, staff, or daily briefs.
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      onClick={() => handleSend(q)}
                      className="text-[11px] bg-white hover:bg-primary-50 border border-gray-200 hover:border-secondary-300 text-gray-700 px-2.5 py-1.5 rounded-full transition-colors shadow-xs"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isLastStreamingBubble =
                  isLoading && idx === messages.length - 1 && msg.role === "ai" && !msg.text;
                if (isLastStreamingBubble) return null;

                return (
                  <div
                    key={msg.id}
                    className={`group flex flex-col ${
                      msg.role === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div className="flex items-start gap-1 max-w-[92%]">
                      {msg.role === "user" && !isLoading && (
                        <button
                          onClick={() => deleteMessagePair(msg.id, activeThreadId)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-gray-400 hover:text-red-600 transition-opacity mt-1"
                          title="Delete this request & response"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                      <div
                        className={`p-2.5 rounded-xl text-xs ${
                          msg.role === "user"
                            ? "bg-primary-950 text-white rounded-br-none leading-relaxed"
                            : "bg-white border border-gray-200 text-gray-800 rounded-bl-none shadow-sm"
                        }`}
                      >
                        {msg.role === "ai" ? <FormattedAIText text={msg.text} /> : msg.text}
                      </div>
                      {msg.role === "ai" && !isLoading && (
                        <button
                          onClick={() => deleteSingleMessage(msg.id, activeThreadId)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-gray-400 hover:text-red-600 transition-opacity mt-1"
                          title="Delete this response"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {msg.role === "ai" && (
                      <div className="mt-1 flex items-center gap-1.5 px-0.5 flex-wrap">
                        {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                          <span className="text-[10px] text-gray-400">
                            Checked: {msg.toolsUsed.join(", ")}
                          </span>
                        )}
                        {speakingMessageId === msg.id ? (
                          <button
                            onClick={stopSpeech}
                            className="text-[10px] font-semibold text-red-600 hover:text-red-700 flex items-center gap-0.5"
                          >
                            <Square className="w-2.5 h-2.5 fill-current" /> Stop
                          </button>
                        ) : (
                          <button
                            onClick={() => speakMessage(msg.id, msg.text)}
                            className="text-[10px] text-gray-400 hover:text-primary-900 flex items-center gap-0.5"
                            title="Listen"
                          >
                            <Volume2 className="w-3 h-3" /> Listen
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {isLoading && (
              <div className="flex justify-start items-center gap-2">
                <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl rounded-bl-none shadow-sm flex items-center gap-2 text-[11px] text-gray-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-secondary-500" />
                  <span>{statusText}</span>
                </div>
                <button
                  onClick={cancelActiveRequest}
                  className="text-[10px] font-semibold text-red-600 hover:text-red-700 px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100"
                >
                  Stop
                </button>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        )}

        {/* Input area */}
        <div className="px-3 py-2.5 border-t border-gray-200 bg-white flex items-center gap-2 flex-shrink-0">
          <button
            onClick={toggleRecording}
            disabled={isLoading || voiceState === "transcribing"}
            className={`w-9 h-9 rounded-full flex-shrink-0 flex items-center justify-center transition-colors disabled:opacity-40 ${
              voiceState === "recording"
                ? "bg-red-600 text-white animate-pulse ring-2 ring-red-300"
                : voiceState === "transcribing"
                ? "bg-amber-100 text-amber-700"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200 hover:text-gray-800"
            }`}
            title={voiceState === "recording" ? "Stop & send voice" : "Speak to MyShule"}
          >
            {voiceState === "recording" ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : voiceState === "transcribing" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend(input)}
            placeholder={
              voiceState === "recording"
                ? "Listening… speak clearly"
                : "Ask about students, fees, clinic, brief…"
            }
            disabled={voiceState === "transcribing"}
            className="flex-1 bg-gray-100 border border-transparent focus:outline-none focus:ring-2 focus:ring-secondary-500 rounded-full px-3.5 py-2 text-xs text-gray-800"
          />
          <button
            onClick={() => handleSend(input)}
            disabled={!input.trim() || isLoading || voiceState !== "idle"}
            className="w-9 h-9 rounded-full flex-shrink-0 flex items-center justify-center bg-primary-950 text-white hover:bg-primary-900 disabled:opacity-40 transition-colors"
            title="Send"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
