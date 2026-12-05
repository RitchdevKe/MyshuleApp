"use client";

import { useState, useEffect, useCallback } from "react";

export type AIChatMessage = {
  id: string;
  role: "user" | "ai";
  text: string;
  toolsUsed?: string[];
  auditId?: string;
  createdAt: number;
};

export type AIChatThread = {
  id: string;
  title: string;
  updatedAt: number;
  messages: AIChatMessage[];
};

const STORAGE_THREADS_KEY = "myshule_ai_chat_threads_v1";
const STORAGE_ACTIVE_ID_KEY = "myshule_ai_active_thread_v1";
const MAX_THREADS = 40;

function generateId(prefix: string): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${prefix}`;
}

function buildThreadTitle(messages: AIChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user" && m.text.trim());
  if (!firstUser) return "New Chat";
  const clean = firstUser.text.trim().replace(/\s+/g, " ");
  return clean.length > 44 ? `${clean.slice(0, 44)}…` : clean;
}

function createEmptyThread(): AIChatThread {
  return {
    id: generateId("chat"),
    title: "New Chat",
    updatedAt: Date.now(),
    messages: [],
  };
}

function deleteAuditLogRemote(auditId?: string) {
  if (!auditId) return;
  fetch(`/api/ai/history?id=${encodeURIComponent(auditId)}`, {
    method: "DELETE",
  }).catch(() => {});
}

export function useAIChatHistory() {
  const [threads, setThreads] = useState<AIChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const rawThreads = localStorage.getItem(STORAGE_THREADS_KEY);
      const rawActiveId = localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
      let parsed: AIChatThread[] = [];
      if (rawThreads) {
        const candidate = JSON.parse(rawThreads);
        if (Array.isArray(candidate)) {
          parsed = candidate.filter(
            (t) => t && typeof t.id === "string" && Array.isArray(t.messages)
          );
        }
      }

      if (parsed.length === 0) {
        const fresh = createEmptyThread();
        setThreads([fresh]);
        setActiveThreadId(fresh.id);
      } else {
        setThreads(parsed);
        const match = parsed.find((t) => t.id === rawActiveId);
        setActiveThreadId(match ? match.id : parsed[0].id);
      }
    } catch {
      const fresh = createEmptyThread();
      setThreads([fresh]);
      setActiveThreadId(fresh.id);
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated || threads.length === 0) return;
    try {
      localStorage.setItem(STORAGE_THREADS_KEY, JSON.stringify(threads.slice(0, MAX_THREADS)));
      if (activeThreadId) {
        localStorage.setItem(STORAGE_ACTIVE_ID_KEY, activeThreadId);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [threads, activeThreadId, hydrated]);

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0] || null;
  const messages = activeThread?.messages || [];

  const startNewChat = useCallback(() => {
    // If current thread is already empty, reuse it
    const existingEmpty = threads.find((t) => t.messages.length === 0);
    if (existingEmpty) {
      setActiveThreadId(existingEmpty.id);
      return existingEmpty.id;
    }

    const fresh = createEmptyThread();
    setThreads((prev) => [fresh, ...prev].slice(0, MAX_THREADS));
    setActiveThreadId(fresh.id);
    return fresh.id;
  }, [threads]);

  const selectChat = useCallback((threadId: string) => {
    setActiveThreadId(threadId);
  }, []);

  const appendMessage = useCallback(
    (msg: AIChatMessage, targetThreadId?: string): string => {
      const resolvedThreadId = targetThreadId || activeThreadId || generateId("chat");

      setThreads((prev) => {
        const exists = prev.some((t) => t.id === resolvedThreadId);
        const base = exists
          ? prev
          : [{ id: resolvedThreadId, title: "New Chat", updatedAt: Date.now(), messages: [] }, ...prev];

        const next = base.map((t) => {
          if (t.id !== resolvedThreadId) return t;
          const nextMessages = [...t.messages, msg];
          return {
            ...t,
            title: buildThreadTitle(nextMessages),
            updatedAt: Date.now(),
            messages: nextMessages,
          };
        });

        // Keep active updated thread near top when it gets new content
        const updatedItem = next.find((t) => t.id === resolvedThreadId);
        const others = next.filter((t) => t.id !== resolvedThreadId);
        return updatedItem ? [updatedItem, ...others].slice(0, MAX_THREADS) : next;
      });

      if (!activeThreadId || targetThreadId === undefined) {
        setActiveThreadId(resolvedThreadId);
      }
      return resolvedThreadId;
    },
    [activeThreadId]
  );

  const updateMessage = useCallback(
    (
      threadId: string,
      msgId: string,
      updater: (prev: AIChatMessage) => AIChatMessage
    ) => {
      setThreads((prev) =>
        prev.map((t) => {
          if (t.id !== threadId) return t;
          return {
            ...t,
            updatedAt: Date.now(),
            messages: t.messages.map((m) => (m.id === msgId ? updater(m) : m)),
          };
        })
      );
    },
    []
  );

  const deleteMessagePair = useCallback(
    (userMessageId: string, targetThreadId?: string) => {
      const resolvedThreadId = targetThreadId || activeThreadId;
      const targetThread = threads.find((t) => t.id === resolvedThreadId);
      if (!targetThread) return;

      const idx = targetThread.messages.findIndex((m) => m.id === userMessageId);
      if (idx === -1) return;

      const idsToRemove = new Set<string>([userMessageId]);
      const pairedNext = targetThread.messages[idx + 1];
      if (pairedNext && pairedNext.role === "ai") {
        idsToRemove.add(pairedNext.id);
        deleteAuditLogRemote(pairedNext.auditId);
      }
      deleteAuditLogRemote(targetThread.messages[idx].auditId);

      setThreads((prev) =>
        prev.map((t) => {
          if (t.id !== resolvedThreadId) return t;
          const remaining = t.messages.filter((m) => !idsToRemove.has(m.id));
          return {
            ...t,
            title: buildThreadTitle(remaining),
            updatedAt: Date.now(),
            messages: remaining,
          };
        })
      );
    },
    [activeThreadId, threads]
  );

  const deleteSingleMessage = useCallback(
    (messageId: string, targetThreadId?: string) => {
      const resolvedThreadId = targetThreadId || activeThreadId;
      const targetThread = threads.find((t) => t.id === resolvedThreadId);
      const targetMsg = targetThread?.messages.find((m) => m.id === messageId);
      if (targetMsg?.auditId) {
        deleteAuditLogRemote(targetMsg.auditId);
      }

      setThreads((prev) =>
        prev.map((t) => {
          if (t.id !== resolvedThreadId) return t;
          const remaining = t.messages.filter((m) => m.id !== messageId);
          return {
            ...t,
            title: buildThreadTitle(remaining),
            updatedAt: Date.now(),
            messages: remaining,
          };
        })
      );
    },
    [activeThreadId, threads]
  );

  const deleteChat = useCallback(
    (threadId: string) => {
      const toDelete = threads.find((t) => t.id === threadId);
      if (toDelete) {
        for (const m of toDelete.messages) {
          if (m.auditId) deleteAuditLogRemote(m.auditId);
        }
      }

      setThreads((prev) => {
        const remaining = prev.filter((t) => t.id !== threadId);
        if (remaining.length === 0) {
          const fresh = createEmptyThread();
          setActiveThreadId(fresh.id);
          return [fresh];
        }
        if (activeThreadId === threadId) {
          setActiveThreadId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeThreadId, threads]
  );

  const clearAllChats = useCallback(() => {
    fetch("/api/ai/history?all=true", { method: "DELETE" }).catch(() => {});
    const fresh = createEmptyThread();
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
  }, []);

  return {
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
  };
}

export type StreamChatCallbacks = {
  onStatus?: (statusText: string) => void;
  onDelta?: (chunkText: string) => void;
  onDone?: (payload: {
    response: string;
    spokenText?: string;
    toolsUsed?: string[];
    latencyMs?: number;
    auditId?: string;
  }) => void;
};

export async function streamAIChat(
  body: {
    prompt: string;
    schoolLevel: string;
    isVoice?: boolean;
    history: Array<{ role: string; parts: Array<{ text: string }> }>;
  },
  callbacks: StreamChatCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  });

  if (!res.ok) {
    let msg = `Server error (${res.status})`;
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
    } catch {
      // Ignore parse errors
    }
    throw new Error(msg);
  }

  const contentType = res.headers.get("content-type") || "";
  if (!res.body || contentType.includes("application/json")) {
    const data = await res.json();
    if (data?.error) throw new Error(data.error);
    callbacks.onDone?.(data);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let receivedDone = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      let evt: any;
      try {
        evt = JSON.parse(trimmed);
      } catch {
        continue;
      }

      if (evt.type === "status" && typeof evt.text === "string") {
        callbacks.onStatus?.(evt.text);
      } else if (evt.type === "delta" && typeof evt.text === "string") {
        callbacks.onDelta?.(evt.text);
      } else if (evt.type === "done") {
        receivedDone = true;
        callbacks.onDone?.(evt);
      } else if (evt.type === "error") {
        throw new Error(evt.error || "Streaming AI error");
      }
    }
  }

  if (buffer.trim()) {
    try {
      const evt = JSON.parse(buffer.trim());
      if (evt.type === "done") {
        receivedDone = true;
        callbacks.onDone?.(evt);
      } else if (evt.type === "error") {
        throw new Error(evt.error || "Streaming AI error");
      }
    } catch (err) {
      if (err instanceof Error && !receivedDone) throw err;
    }
  }
}
