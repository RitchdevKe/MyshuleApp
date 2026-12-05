'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { Mic, Square, Loader2, Volume2, X, Plus, History, Trash2 } from 'lucide-react';
import { useSchoolLevel } from '@/contexts/SchoolLevelContext';
import { VoicePlaybackController } from '@/lib/ai/voice-client';
import { useVoiceRecorder } from '@/lib/ai/useVoiceRecorder';
import { useAIChatHistory, streamAIChat } from '@/lib/ai/useAIChatHistory';
import { FormattedAIText } from '@/components/ai/FormattedAIText';

const STARTER_PROMPTS = [
  "Give me today's daily brief",
  "How many students are present today?",
  "Which students have been sick lately and why?",
  "Show school financial overview and top debtors",
];

function formatRelativeTime(ts: number): string {
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString();
}

export default function AskMyShuleClient() {
  const { schoolLevel } = useSchoolLevel();
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [statusText, setStatusText] = useState('Querying live school data…');
  const [isReadingId, setIsReadingId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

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

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const playbackRef = useRef<VoicePlaybackController | null>(null);
  if (!playbackRef.current && typeof window !== 'undefined') {
    playbackRef.current = new VoicePlaybackController();
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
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

  // Warm cache on mount / school level change
  useEffect(() => {
    fetch('/api/ai/warm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolLevel }),
    }).catch(() => {});
  }, [schoolLevel]);

  const stopReading = useCallback(() => {
    playbackRef.current?.stop();
    setIsReadingId(null);
  }, []);

  const cancelActiveRequest = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsLoading(false);
  }, []);

  const handleReadAloud = useCallback((text: string, id: string) => {
    if (!playbackRef.current) return;
    playbackRef.current.speak(text, {
      onStart: () => setIsReadingId(id),
      onEnd: () => setIsReadingId((cur) => (cur === id ? null : cur)),
    });
  }, []);

  const handleNewChat = useCallback(() => {
    cancelActiveRequest();
    stopReading();
    startNewChat();
    setShowHistory(false);
    setConfirmClearAll(false);
  }, [cancelActiveRequest, startNewChat, stopReading]);

  const handleSendMessage = useCallback(
    async (overridePrompt?: string, opts?: { isVoice?: boolean }) => {
      const promptText = (overridePrompt ?? inputValue).trim();
      if (!promptText || isLoading) return;

      stopReading();
      setShowHistory(false);

      const current = messagesRef.current;
      const now = Date.now();
      const userMsgId = `${now}-u`;
      const aiMsgId = `${now + 1}-m`;

      const historyPayload = current.slice(-10).map((msg) => ({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.text }],
      }));

      const threadId = appendMessage(
        {
          id: userMsgId,
          role: 'user',
          text: promptText,
          createdAt: now,
        },
        activeThreadId
      );

      appendMessage(
        {
          id: aiMsgId,
          role: 'ai',
          text: '',
          createdAt: now + 1,
        },
        threadId
      );

      if (!overridePrompt) setInputValue('');
      setStatusText('Querying live school data…');
      setIsLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        let finalReply = '';
        let spokenReply = '';

        await streamAIChat(
          {
            prompt: promptText,
            schoolLevel,
            isVoice: Boolean(opts?.isVoice),
            history: historyPayload,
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
              finalReply = payload.response || finalReply || 'No response';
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

        if (opts?.isVoice && (spokenReply || finalReply)) {
          handleReadAloud(spokenReply || finalReply, aiMsgId);
        }
      } catch (error: any) {
        if (error?.name === 'AbortError') {
          updateMessage(threadId, aiMsgId, (prev) => ({
            ...prev,
            text: prev.text ? `${prev.text}\n\n_(Stopped)_` : '_Request stopped._',
          }));
        } else {
          console.error('Error fetching AI response:', error);
          updateMessage(threadId, aiMsgId, (prev) => ({
            ...prev,
            text: error?.message || 'Sorry, I encountered an error while processing your request.',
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
      handleReadAloud,
      inputValue,
      isLoading,
      schoolLevel,
      stopReading,
      updateMessage,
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
    onBeforeStart: stopReading,
    onInterim: (liveText) => setInputValue(liveText),
    onTranscript: (transcript) => handleSendMessage(transcript, { isVoice: true }),
  });

  const nonEmptyThreads = threads.filter((t) => t.messages.length > 0);

  return (
    <div className="flex flex-col h-[70vh] bg-slate-900 rounded-3xl backdrop-blur-xl border border-slate-700/50 shadow-xl overflow-hidden">
      {/* Top Toolbar: New Chat, History & Delete controls */}
      <div className="px-4 py-3 border-b border-slate-700/60 bg-slate-950/50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300 truncate">
            MyShule AI Assistant
          </span>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
            {schoolLevel}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleNewChat}
            className="text-xs font-semibold flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Chat
          </button>

          <button
            onClick={() => {
              setShowHistory((v) => !v);
              setConfirmClearAll(false);
            }}
            className={`text-xs font-semibold flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors ${
              showHistory
                ? 'bg-slate-200 text-slate-900 border-slate-200'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            History ({nonEmptyThreads.length})
          </button>

          {messages.length > 0 && !isLoading && (
            <button
              onClick={() => deleteChat(activeThreadId)}
              className="text-xs font-medium flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-950/50 border border-slate-700/70 transition-colors"
              title="Delete this chat"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Chat
            </button>
          )}
        </div>
      </div>

      {/* Status Banner */}
      {(voiceState !== 'idle' || voiceError) && (
        <div
          className={`px-4 py-2 text-xs flex items-center justify-between border-b ${
            voiceError
              ? 'bg-red-950/70 border-red-800 text-red-200'
              : 'bg-rose-950/70 border-rose-800 text-rose-200'
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            {voiceState === 'recording' && (
              <>
                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                Recording ({elapsedSeconds}s) — tap stop to send
              </>
            )}
            {voiceState === 'transcribing' && (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Transcribing your question…
              </>
            )}
            {voiceError && voiceState === 'idle' && voiceError}
          </span>
          {voiceState === 'recording' ? (
            <button onClick={cancelRecording} className="font-bold uppercase tracking-wider hover:underline">
              Cancel
            </button>
          ) : voiceError ? (
            <button onClick={() => setVoiceError(null)} aria-label="Dismiss">
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      )}

      {showHistory ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-700/60">
            <h3 className="text-sm font-semibold text-slate-200">Saved Conversations</h3>
            {nonEmptyThreads.length > 0 && (
              confirmClearAll ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      clearAllChats();
                      setConfirmClearAll(false);
                      setShowHistory(false);
                    }}
                    className="text-xs font-semibold px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white"
                  >
                    Confirm Clear All
                  </button>
                  <button
                    onClick={() => setConfirmClearAll(false)}
                    className="text-xs text-slate-400 hover:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmClearAll(true)}
                  className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All History
                </button>
              )
            )}
          </div>

          {nonEmptyThreads.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-400">
              No previous chats saved yet.
            </div>
          ) : (
            nonEmptyThreads.map((t) => {
              const isCurrent = t.id === activeThreadId;
              return (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-colors ${
                    isCurrent
                      ? 'bg-slate-800/90 border-blue-500/60'
                      : 'bg-slate-800/40 border-slate-700/60 hover:bg-slate-800/70'
                  }`}
                >
                  <button
                    onClick={() => {
                      selectChat(t.id);
                      setShowHistory(false);
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <p className="text-sm font-medium text-slate-100 truncate">{t.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {formatRelativeTime(t.updatedAt)} · {Math.ceil(t.messages.length / 2)} request(s)
                    </p>
                  </button>
                  <button
                    onClick={() => deleteChat(t.id)}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 transition-colors"
                    title="Delete chat"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-4">
              <div className="w-16 h-16 bg-primary-900/50 rounded-full flex items-center justify-center border border-primary-800">
                <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-primary-400">
                  <path d="M12 8V4H8"></path>
                  <rect width="16" height="12" x="4" y="8" rx="2"></rect>
                  <path d="M2 14h2"></path>
                  <path d="M20 14h2"></path>
                  <path d="M15 13v2"></path>
                  <path d="M9 13v2"></path>
                </svg>
              </div>
              <p className="text-lg text-slate-200 font-semibold">
                Hello! Ask MyShule anything ({schoolLevel} Scope)
              </p>
              <p className="text-sm text-slate-400 max-w-md text-center">
                Ask by voice or text about daily attendance, student fee clearance, sick clinic visits, grades, staff leave, or daily briefs.
              </p>
              <div className="flex flex-wrap justify-center gap-2 max-w-xl pt-2">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    onClick={() => handleSendMessage(q)}
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-full transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message, idx) => {
              const isEmptyStreamingPlaceholder =
                isLoading && idx === messages.length - 1 && message.role === 'ai' && !message.text;
              if (isEmptyStreamingPlaceholder) return null;

              return (
                <div
                  key={message.id}
                  className={`group flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div className={`flex flex-col max-w-[82%] ${message.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div className="flex items-start gap-2">
                      {message.role === 'user' && !isLoading && (
                        <button
                          onClick={() => deleteMessagePair(message.id, activeThreadId)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-slate-500 hover:text-rose-400 transition-opacity mt-1.5"
                          title="Delete this request & response"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <div
                        className={`p-4 rounded-2xl text-sm ${
                          message.role === 'user'
                            ? 'bg-blue-600 text-white rounded-tr-sm'
                            : 'bg-slate-800 text-slate-200 border border-slate-700 rounded-tl-sm'
                        }`}
                      >
                        {message.role === 'ai' ? (
                          <FormattedAIText text={message.text} />
                        ) : (
                          <p className="whitespace-pre-wrap leading-relaxed">{message.text}</p>
                        )}
                      </div>
                      {message.role === 'ai' && !isLoading && (
                        <button
                          onClick={() => deleteSingleMessage(message.id, activeThreadId)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-slate-500 hover:text-rose-400 transition-opacity mt-1.5"
                          title="Delete this response"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {message.role === 'ai' && (
                      <div className="mt-2 flex items-center gap-3">
                        {message.toolsUsed && message.toolsUsed.length > 0 && (
                          <span className="text-[11px] text-slate-400">
                            Checked: {message.toolsUsed.join(', ')}
                          </span>
                        )}
                        {isReadingId === message.id ? (
                          <button
                            onClick={stopReading}
                            className="text-xs flex items-center gap-1.5 text-red-400 hover:text-red-300 transition-colors bg-slate-800/50 px-2.5 py-1.5 rounded-lg border border-slate-700/50"
                          >
                            <Square className="w-3 h-3 fill-current" />
                            Stop Reading
                          </button>
                        ) : (
                          <button
                            onClick={() => handleReadAloud(message.text, message.id)}
                            className="text-xs flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors bg-slate-800/50 px-2.5 py-1.5 rounded-lg border border-slate-700/50 hover:bg-slate-700/50"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            Read
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {isLoading && (
            <div className="flex justify-start items-center gap-3">
              <div className="bg-slate-800 border border-slate-700 px-4 py-3 rounded-2xl rounded-tl-sm flex gap-2 items-center text-xs text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-secondary-400" />
                {statusText}
              </div>
              <button
                onClick={cancelActiveRequest}
                className="text-xs font-semibold text-rose-400 hover:text-rose-300 bg-rose-950/40 px-3 py-1.5 rounded-xl border border-rose-900/50"
              >
                Stop
              </button>
            </div>
          )}
          <div ref={messagesEndRef} className="h-1" />
        </div>
      )}

      <div className="p-4 border-t border-slate-700/50 bg-slate-800/30">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex gap-3 items-center"
        >
          <button
            type="button"
            onClick={toggleRecording}
            disabled={isLoading || voiceState === 'transcribing'}
            className={`p-3.5 rounded-2xl transition-colors flex-shrink-0 disabled:opacity-40 ${
              voiceState === 'recording'
                ? 'bg-red-600 text-white animate-pulse'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
            }`}
            title={voiceState === 'recording' ? 'Stop & send voice' : 'Speak'}
          >
            {voiceState === 'recording' ? (
              <Square className="w-5 h-5 fill-current" />
            ) : voiceState === 'transcribing' ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Mic className="w-5 h-5" />
            )}
          </button>
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={voiceState === 'recording' ? 'Listening… speak clearly' : 'Ask anything…'}
            className="flex-1 bg-slate-900 border border-slate-700 text-white px-5 py-3.5 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-500 shadow-inner"
            disabled={isLoading || voiceState === 'transcribing'}
          />
          <button
            type="submit"
            disabled={isLoading || !inputValue.trim() || voiceState !== 'idle'}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-3.5 rounded-2xl font-medium transition-colors flex items-center gap-2 shadow-lg shadow-blue-900/20"
          >
            <span>Send</span>
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13"></line>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
}
