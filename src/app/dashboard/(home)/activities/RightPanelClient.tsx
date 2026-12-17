"use client";

import React from 'react';
import Link from 'next/link';
import { FileWarning, Gift, Megaphone } from 'lucide-react';

type Approval = { id: string; title: string; subtitle: string; type: string; href: string };
type Birthday = { id: string; name: string; role: string };
type Announcement = { id: string; title: string; date: string };

// Approvals are actioned on their own module pages (HR leave requests, Finance budget approvals),
// where the approval is recorded and audited. This panel only lists what is pending and links there.
export default function RightPanelClient({
  initialApprovals,
  birthdays,
  announcements = [],
}: {
  initialApprovals: Approval[],
  birthdays: Birthday[],
  announcements?: Announcement[],
}) {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl shadow-md border border-slate-100 p-6 backdrop-blur-xl">
        <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
          <FileWarning className="w-5 h-5 text-amber-500" /> Pending Approvals
        </h3>
        {initialApprovals.length === 0 ? (
          <p className="text-sm text-slate-500">No pending approvals.</p>
        ) : (
          <div className="space-y-4">
            {initialApprovals.map((approval) => (
              <div key={approval.id} className={`p-4 rounded-2xl border ${approval.type === 'Budget' ? 'bg-amber-50 border-amber-100' : 'bg-slate-50 border-slate-100'}`}>
                <p className="text-sm font-semibold text-slate-800">{approval.title}</p>
                <p className="text-xs text-slate-500 mt-1">{approval.subtitle}</p>
                <Link
                  href={approval.href}
                  className={`mt-3 block text-center py-1.5 rounded-lg text-xs font-bold transition-colors ${approval.type === 'Budget' ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-primary-900 text-white hover:bg-primary-800'}`}
                >
                  Review
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-3xl shadow-md border border-slate-100 p-6 backdrop-blur-xl">
        <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-indigo-500" /> Recent Announcements
        </h3>
        {announcements.length === 0 ? (
          <p className="text-sm text-slate-500">No announcements yet.</p>
        ) : (
          <div className="space-y-3">
            {announcements.map((a) => (
              <Link key={a.id} href="/dashboard/communication/announcements" className="block p-3 rounded-xl bg-slate-50 border border-slate-100 hover:bg-indigo-50 transition-colors">
                <p className="text-sm font-semibold text-slate-800 truncate">{a.title}</p>
                <p className="text-xs text-slate-500">{a.date}</p>
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-3xl shadow-md border border-slate-100 p-6 backdrop-blur-xl">
        <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
          <Gift className="w-5 h-5 text-pink-500" /> Today&apos;s Birthdays
        </h3>
        {birthdays.length === 0 ? (
          <p className="text-sm text-slate-500">No birthdays today.</p>
        ) : (
          <div className="space-y-3">
            {birthdays.map((person) => (
              <div key={person.id} className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-pink-50 text-pink-600 flex items-center justify-center font-bold text-sm">
                  {person.name.charAt(0)}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">{person.name}</p>
                  <p className="text-xs text-slate-500">{person.role}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
