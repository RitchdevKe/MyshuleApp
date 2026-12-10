import React from "react";
import { MessageSquare, Bell, CheckCircle2 } from "lucide-react";
import { getConversations, getUsersForNewMessage, getBroadcastOptions, getCurrentUserId } from "./actions";
import HubClient from "./HubClient";

export default async function HubAndMessagesPage() {
  const [conversations, users, broadcast, currentUserId] = await Promise.all([
    getConversations(),
    getUsersForNewMessage(),
    getBroadcastOptions(),
    getCurrentUserId(),
  ]);

  const unreadCount = conversations.reduce((sum, c) => sum + (c.unread ? 1 : 0), 0);
  const total = conversations.length;

  return (
    <div className="space-y-6">
      {/* Quick Overview Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
         <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
            <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
               <MessageSquare className="w-6 h-6" />
            </div>
            <div>
               <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">Unread Messages</p>
               <h3 className="text-2xl font-black text-slate-800">{unreadCount}</h3>
            </div>
         </div>
         <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
               <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
               <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">Total Conversations</p>
               <h3 className="text-2xl font-black text-slate-800">{total}</h3>
            </div>
         </div>
         <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
            <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
               <Bell className="w-6 h-6" />
            </div>
            <div>
               <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">SMS/Email Logged</p>
               <h3 className="text-2xl font-black text-slate-800">{broadcast.logCount}</h3>
            </div>
         </div>
      </div>

      <HubClient 
        initialConversations={conversations} 
        users={users} 
        currentUserId={currentUserId}
        broadcast={broadcast}
      />
    </div>
  );
}
