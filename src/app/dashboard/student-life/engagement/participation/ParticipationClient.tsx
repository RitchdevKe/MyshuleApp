"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Filter, Activity, Users, Percent, ClipboardList, ExternalLink } from "lucide-react";
import type { ActivityRow, ClassRow } from "../_lib/data";

const TYPE_LABEL: Record<ActivityRow["type"], string> = { CLUB: "Club", SPORT: "Sport", SOCIETY: "Society" };

type Props = {
  activities: ActivityRow[];
  classRows: ClassRow[];
  totalStudents: number;
  participating: number;
  participationRate: number;
  totalMemberships: number;
};

export default function ParticipationClient({ activities, classRows, totalStudents, participating, participationRate, totalMemberships }: Props) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState<ActivityRow["type"] | "All">("All");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter(
      (a) => (type === "All" || a.type === type) && (!q || a.name.toLowerCase().includes(q) || (a.patron ?? "").toLowerCase().includes(q)),
    );
  }, [activities, search, type]);

  const cards = [
    { label: "Activities", value: activities.length, icon: ClipboardList, cls: "bg-primary-50 text-primary-900" },
    { label: "Memberships", value: totalMemberships, icon: Users, cls: "bg-blue-50 text-blue-600" },
    { label: "Participation rate", value: `${participationRate}%`, sub: `${participating} of ${totalStudents} active students`, icon: Percent, cls: "bg-emerald-50 text-emerald-600" },
  ];

  return (
    <div className="p-6 space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${c.cls}`}><Icon className="w-6 h-6" /></div>
              <div>
                <p className="text-sm font-medium text-slate-500">{c.label}</p>
                <h4 className="text-2xl font-bold text-slate-800">{c.value}</h4>
                {c.sub && <p className="text-xs text-slate-500">{c.sub}</p>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search activities or patrons..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 shadow-sm"
          />
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ActivityRow["type"] | "All")}
              className="pl-9 pr-8 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 focus:outline-none appearance-none shadow-sm cursor-pointer"
            >
              <option value="All">All types</option>
              <option value="CLUB">Clubs</option>
              <option value="SPORT">Sports</option>
              <option value="SOCIETY">Societies</option>
            </select>
          </div>
          <Link
            href="/dashboard/student-life/activities/clubs"
            className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 transition-colors shadow-sm"
          >
            <ExternalLink className="w-4 h-4" /> Manage activities
          </Link>
        </div>
      </div>

      <p className="text-xs text-slate-500 font-medium">
        Activities and memberships are managed in Student Life &gt; Activities. This page shows who is taking part.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {filtered.length === 0 && (
          <div className="col-span-full py-12 text-center text-slate-500 border border-dashed border-slate-200 rounded-2xl">
            {activities.length === 0 ? "No activities have been set up yet. Add clubs and sports in Student Life > Activities." : "No activities match your search."}
          </div>
        )}
        {filtered.map((a) => (
          <div key={a.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center text-primary-900 mb-4"><Activity className="w-5 h-5" /></div>
            <h3 className="font-bold text-slate-800 mb-1 truncate" title={a.name}>{a.name}</h3>
            <div className="flex items-center gap-2 mb-4">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 bg-slate-100 px-2 py-0.5 rounded-lg">{TYPE_LABEL[a.type]}</span>
              <span className="text-xs text-slate-500 truncate">{a.patron ? `Patron: ${a.patron}` : "No patron assigned"}</span>
            </div>
            <div className="pt-4 border-t border-slate-100 flex justify-between items-center text-sm">
              <span className="font-medium text-slate-500">Members</span>
              <span className="font-bold text-slate-800">{a.members}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 font-bold text-slate-800">Participation by class</div>
        {classRows.length === 0 ? (
          <div className="py-10 text-center text-slate-500 text-sm">No active students found.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="py-3 px-5">Class</th><th className="py-3 px-5">Active students</th><th className="py-3 px-5">In 1+ activity</th><th className="py-3 px-5 w-1/3">Rate</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classRows.map((c) => (
                <tr key={c.name}>
                  <td className="py-3 px-5 font-bold text-slate-800">{c.name}</td>
                  <td className="py-3 px-5">{c.total}</td>
                  <td className="py-3 px-5">{c.active}</td>
                  <td className="py-3 px-5">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-slate-100 rounded-full h-2"><div className="bg-emerald-500 h-2 rounded-full" style={{ width: `${c.pct}%` }} /></div>
                      <span className="font-bold text-slate-700 w-10 text-right">{c.pct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
