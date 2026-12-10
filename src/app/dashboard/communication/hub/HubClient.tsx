"use client";

import React, { useState, useEffect, useRef } from "react";
import { MessageSquare, Search, Plus, User, Send, X, Radio } from "lucide-react";
import { getConversationMessages, sendMessage, recordBroadcast } from "./actions";

interface BroadcastOptions {
  classes: { id: string; name: string }[];
  parents: { id: string; name: string; phone: string }[];
  templates: { id: string; name: string; channel: string; subject: string | null; body: string }[];
  triggers: { id: string; event: string; channel: string; isActive: boolean; template: string | null }[];
  logCount: number;
}

interface ConversationInfo {
  id: string;
  sender: string;
  role: string;
  preview: string;
  time: string;
  unread: boolean;
}

interface UserOption {
  id: string;
  name: string;
  role: string;
}

interface MessageInfo {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  time: string;
}

export default function HubClient({ initialConversations, users, currentUserId, broadcast }: { initialConversations: ConversationInfo[], users: UserOption[], currentUserId: string, broadcast: BroadcastOptions }) {
  const [conversations, setConversations] = useState(initialConversations);
  useEffect(() => { setConversations(initialConversations); }, [initialConversations]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newChatText, setNewChatText] = useState("");
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [bc, setBc] = useState({ target: "CLASS_PARENTS" as "PARENT" | "CLASS_PARENTS", parentId: "", classId: "", channel: "SMS" as "SMS" | "EMAIL", subject: "", body: "" });
  const [bcError, setBcError] = useState<string | null>(null);
  const [bcSaving, setBcSaving] = useState(false);

  const handleBroadcast = async () => {
    setBcError(null);
    if (bc.target === "PARENT" && !bc.parentId) return setBcError("Choose a parent.");
    if (bc.target === "CLASS_PARENTS" && !bc.classId) return setBcError("Choose a class.");
    if (!bc.body.trim()) return setBcError("Message cannot be empty.");
    setBcSaving(true);
    try {
      const res = await recordBroadcast(bc);
      if (!res.ok) return setBcError(res.error);
      setShowBroadcast(false);
      setBc(p => ({ ...p, body: "", subject: "" }));
      setNotice(`Recorded for ${res.recorded} recipient(s). NOT sent: no SMS/email gateway is configured.`);
    } catch (e) {
      setBcError(e instanceof Error ? e.message : "Could not record the message.");
    } finally {
      setBcSaving(false);
    }
  };
  const [activeChat, setActiveChat] = useState<string | null>(initialConversations[0]?.id || null);
  const [messages, setMessages] = useState<MessageInfo[]>([]);
  const [search, setSearch] = useState("");
  const [composeText, setComposeText] = useState("");
  const [loadingMsg, setLoadingMsg] = useState(false);
  
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatUser, setNewChatUser] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeChat) {
      getConversationMessages(activeChat).then(msgs => {
        setMessages(msgs);
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      });
    }
  }, [activeChat]);

  const handleSend = async () => {
    if (!composeText.trim() || !activeChat) return;
    setLoadingMsg(true);
    setError(null);
    try {
      const res = await sendMessage({ conversationId: activeChat, content: composeText });
      if (!res.ok) { setError(res.error); return; }
      setComposeText("");
      const msgs = await getConversationMessages(activeChat);
      setMessages(msgs);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the message.");
    } finally {
      setLoadingMsg(false);
    }
  };

  const handleCreateChat = async () => {
    setError(null);
    if (!newChatUser) { setError("Choose a recipient."); return; }
    if (!newChatText.trim()) { setError("Type the first message."); return; }
    setLoadingMsg(true);
    try {
      const res = await sendMessage({ recipientId: newChatUser, content: newChatText });
      if (!res.ok) { setError(res.error); return; }
      const u = users.find(x => x.id === newChatUser);
      setConversations(prev => [
        { id: res.conversationId, sender: u?.name ?? "User", role: u?.role ?? "User", preview: newChatText.trim(), time: new Date().toISOString(), unread: false },
        ...prev.filter(c => c.id !== res.conversationId),
      ]);
      setActiveChat(res.conversationId);
      setShowNewChat(false);
      setNewChatText("");
      setNewChatUser("");
      setNotice("Message saved to the in-app inbox.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the message.");
    } finally {
      setLoadingMsg(false);
    }
  };

  const filtered = conversations.filter(c => !search || c.sender.toLowerCase().includes(search.toLowerCase()));

  const activeChatDetails = conversations.find(c => c.id === activeChat);

  return (
    <>
      {(notice || (error && !showNewChat)) && (
        <div className={`mb-3 px-4 py-3 rounded-xl text-sm font-semibold flex justify-between ${error && !showNewChat ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
          <span>{error && !showNewChat ? error : notice}</span>
          <button onClick={() => { setError(null); setNotice(null); }}><X className="w-4 h-4" /></button>
        </div>
      )}
      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex h-[600px]">
        {/* Sidebar / Message List */}
        <div className="w-full md:w-1/3 border-r border-slate-200/60 flex flex-col bg-slate-50/50">
           <div className="p-5 border-b border-slate-200/60 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                 <h2 className="text-lg font-black text-slate-800">Inbox</h2>
                 <button onClick={() => { setBcError(null); setShowBroadcast(true); }} title="SMS/Email to parents" className="flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl font-bold text-sm">
                    <Radio className="w-4 h-4" />
                    SMS/Email
                 </button>
                 <button onClick={() => { setError(null); setShowNewChat(true); }} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20">
                    <Plus className="w-4 h-4" />
                    New Message
                 </button>
              </div>
              <div className="flex gap-2">
                 <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search messages..." className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" />
                 </div>
              </div>
           </div>
           
           <div className="flex-1 overflow-y-auto">
              {filtered.map((msg) => (
                  <div 
                     key={msg.id} 
                     onClick={() => setActiveChat(msg.id)}
                     className={`p-4 border-b border-slate-100 cursor-pointer transition-colors ${
                        activeChat === msg.id 
                           ? 'bg-secondary-50 border-l-4 border-l-secondary-500 shadow-inner' 
                           : 'hover:bg-slate-100'
                     }`}
                  >
                     <div className="flex justify-between items-start mb-1">
                        <h4 className={`text-sm font-bold ${activeChat === msg.id ? 'text-secondary-900' : (msg.unread ? 'text-slate-900' : 'text-slate-700')}`}>{msg.sender}</h4>
                        <span className={`text-[10px] font-bold ${msg.unread ? 'text-secondary-600' : 'text-slate-400'}`}>
                          {new Date(msg.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                     </div>
                     <p className={`text-xs line-clamp-1 ${msg.unread ? 'font-semibold text-slate-700' : 'text-slate-500'}`}>{msg.preview}</p>
                     <div className="mt-2 flex gap-2">
                        <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${activeChat === msg.id ? 'bg-secondary-200 text-secondary-800' : 'bg-slate-200 text-slate-600'}`}>{msg.role}</span>
                       {msg.unread && <span className="w-2 h-2 rounded-full bg-primary-500 mt-0.5 ml-auto"></span>}
                    </div>
                 </div>
              ))}
              {filtered.length === 0 && (
                <div className="p-8 text-center text-slate-500 text-sm">No conversations found.</div>
              )}
           </div>
        </div>

        {/* Chat Area */}
        <div className="hidden md:flex flex-1 flex-col bg-white">
           {activeChat && activeChatDetails ? (
              <>
                 <div className="p-5 border-b border-slate-200/60 flex justify-between items-center bg-white">
                    <div className="flex items-center gap-3">
                       <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold">
                          <User className="w-5 h-5" />
                       </div>
                       <div>
                          <h3 className="font-bold text-slate-800">{activeChatDetails.sender}</h3>
                          <p className="text-xs font-medium text-slate-500">{activeChatDetails.role}</p>
                       </div>
                    </div>
                 </div>

                 <div className="flex-1 p-6 overflow-y-auto bg-slate-50/50 flex flex-col gap-4">
                    {messages.map((m) => {
                      const isMe = m.senderId === currentUserId;
                      return (
                        <div key={m.id} className={`flex flex-col max-w-[80%] ${isMe ? 'self-end items-end' : 'self-start items-start'}`}>
                           <div className={`p-3 rounded-2xl ${isMe ? 'bg-primary-900 text-white rounded-br-sm shadow-sm shadow-primary-900/20' : 'bg-white border border-slate-200 shadow-sm rounded-bl-sm'}`}>
                              <p className="text-sm">{m.content}</p>
                           </div>
                           <span className="text-[10px] font-bold text-slate-400 mt-1 px-1">
                             {new Date(m.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                           </span>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                 </div>

                 <div className="p-4 border-t border-slate-200/60 bg-white">
                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/60 rounded-2xl p-2 focus-within:ring-2 focus-within:ring-primary-900 focus-within:border-transparent transition-all">
                       <input 
                         type="text" 
                         value={composeText}
                         onChange={e => setComposeText(e.target.value)}
                         onKeyDown={e => e.key === 'Enter' && handleSend()}
                         placeholder="Type a message..." 
                         className="flex-1 bg-transparent px-2 text-sm focus:outline-none" 
                       />
                       <button 
                         onClick={handleSend}
                         disabled={loadingMsg || !composeText.trim()}
                         className="p-2 bg-primary-900 hover:bg-primary-800 disabled:opacity-50 text-white rounded-xl shadow-sm transition-colors"
                       >
                          <Send className="w-4 h-4" />
                       </button>
                    </div>
                 </div>
              </>
           ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400">
                 <MessageSquare className="w-12 h-12 mb-4 opacity-20" />
                 <p className="font-bold text-lg text-slate-500">Select a conversation</p>
                 <p className="text-sm">Or start a new message</p>
              </div>
           )}
        </div>
      </div>

      {showNewChat && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-lg font-black text-slate-800">New Message</h3>
              <button onClick={() => setShowNewChat(false)} className="p-1 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-sm font-bold text-slate-700 mb-1 block">Select Recipient</label>
                <select value={newChatUser} onChange={e => setNewChatUser(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900">
                  <option value="">Select a user...</option>
                  {users.filter(u => u.id !== currentUserId).map(u => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm font-bold text-slate-700 mb-1 block">Message *</label>
                <textarea rows={3} value={newChatText} onChange={e => setNewChatText(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
              </div>
              {error && <p className="text-sm font-semibold text-rose-600">{error}</p>}
            </div>
            <div className="p-5 border-t border-slate-200 flex justify-end gap-3">
              <button onClick={() => setShowNewChat(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
              <button onClick={handleCreateChat} disabled={loadingMsg} className="px-4 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{loadingMsg ? "Saving..." : "Send"}</button>
            </div>
          </div>
        </div>
      )}
      {showBroadcast && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-lg font-black text-slate-800">SMS / Email to parents</h3>
              <button onClick={() => setShowBroadcast(false)} className="p-1 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs font-semibold text-amber-700 bg-amber-50 rounded-xl p-3">No SMS/email gateway is configured. Messages are recorded in the communication log as NOT SENT; nothing is delivered.</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-bold text-slate-700 mb-1 block">Send to *</label>
                  <select value={bc.target} onChange={e => setBc(p => ({ ...p, target: e.target.value as "PARENT" | "CLASS_PARENTS" }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                    <option value="CLASS_PARENTS">Parents of a class</option>
                    <option value="PARENT">One parent/guardian</option>
                  </select>
                </div>
                <div>
                  <label className="text-sm font-bold text-slate-700 mb-1 block">Channel *</label>
                  <select value={bc.channel} onChange={e => setBc(p => ({ ...p, channel: e.target.value as "SMS" | "EMAIL" }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                    <option value="SMS">SMS</option>
                    <option value="EMAIL">Email</option>
                  </select>
                </div>
              </div>
              {bc.target === "CLASS_PARENTS" ? (
                <select value={bc.classId} onChange={e => setBc(p => ({ ...p, classId: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                  <option value="">Select a class...</option>
                  {broadcast.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              ) : (
                <select value={bc.parentId} onChange={e => setBc(p => ({ ...p, parentId: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                  <option value="">Select a parent/guardian...</option>
                  {broadcast.parents.map(p => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}
                </select>
              )}
              <div>
                <label className="text-sm font-bold text-slate-700 mb-1 block">Template</label>
                <select value="" onChange={e => { const t = broadcast.templates.find(x => x.id === e.target.value); if (t) setBc(p => ({ ...p, body: t.body, subject: t.subject ?? p.subject })); }} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                  <option value="">{broadcast.templates.length ? "Use a template..." : "No templates yet (Settings > Communication)"}</option>
                  {broadcast.templates.map(t => <option key={t.id} value={t.id}>{t.name} ({t.channel})</option>)}
                </select>
              </div>
              {bc.channel === "EMAIL" && (
                <input placeholder="Subject" value={bc.subject} onChange={e => setBc(p => ({ ...p, subject: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
              )}
              <textarea rows={4} placeholder="Message *" value={bc.body} onChange={e => setBc(p => ({ ...p, body: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
              <div className="text-xs text-slate-500">
                <p className="font-bold mb-1">Automatic triggers ({broadcast.triggers.length}) - managed in Settings &gt; Communication</p>
                {broadcast.triggers.map(t => <p key={t.id}>{t.event} - {t.channel} - {t.isActive ? "active" : "off"}{t.template ? ` - ${t.template}` : ""}</p>)}
              </div>
              {bcError && <p className="text-sm font-semibold text-rose-600">{bcError}</p>}
            </div>
            <div className="p-5 border-t border-slate-200 flex justify-end gap-3">
              <button onClick={() => setShowBroadcast(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
              <button onClick={handleBroadcast} disabled={bcSaving} className="px-4 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{bcSaving ? "Saving..." : "Record message"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
