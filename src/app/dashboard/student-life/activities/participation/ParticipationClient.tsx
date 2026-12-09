"use client";

import React, { useState } from "react";
import { Star, Search, Users, Activity, UserX } from "lucide-react";

type Row = {
  id: string;
  name: string;
  admissionNumber: string;
  className: string | null;
  clubs: string[];
  sports: string[];
  leadershipRoles: string[];
};

const level = (n: number) => (n >= 3 ? "Highly active" : n >= 1 ? "Active" : "Not participating");
const levelStyle: Record<string, string> = {
  "Highly active": "bg-emerald-100 text-emerald-700",
  Active: "bg-indigo-100 text-indigo-700",
  "Not participating": "bg-slate-100 text-slate-500",
};

export default function ParticipationClient({ rows }: { rows: Row[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "none">("all");

  const count = (r: Row) => r.clubs.length + r.sports.length;
  const participating = rows.filter((r) => count(r) > 0).length;
  const shown = rows.filter((r) => {
    if (filter === "active" && count(r) === 0) return false;
    if (filter === "none" && count(r) > 0) return false;
    const q = search.toLowerCase();
    return !q || r.name.toLowerCase().includes(q) || r.admissionNumber.toLowerCase().includes(q) || (r.className || "").toLowerCase().includes(q);
  });

  return (
    <div className="p-8 space-y-6 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px]">
      <div className="flex items-center gap-2 bg-white/60 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="w-10 h-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center">
          <Star className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-800">Participation</h2>
          <p className="text-xs font-bold text-slate-500">
            Built from club and team memberships. Add or remove members on the Clubs and Sports tabs.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Active students", value: rows.length, icon: Users },
          { label: "Participating", value: participating, icon: Activity },
          { label: "Not participating", value: rows.length - participating, icon: UserX },
          { label: "Participation rate", value: rows.length ? `${Math.round((participating / rows.length) * 100)}%` : "0%", icon: Star },
        ].map((c) => (
          <div key={c.label} className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex flex-col items-center">
            <c.icon className="w-4 h-4 text-slate-400 mb-1" />
            <span className="text-2xl font-black text-slate-800">{c.value}</span>
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider text-center">{c.label}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col md:flex-row gap-3 bg-white/40 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, admission number or class..."
            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex bg-white border border-slate-200 rounded-xl p-1">
          {([
            ["all", "All"],
            ["active", "Participating"],
            ["none", "Not participating"],
          ] as const).map(([v, l]) => (
            <button key={v} onClick={() => setFilter(v)} className={`px-3 py-1 text-xs font-bold rounded-lg ${filter === v ? "bg-amber-500 text-white" : "text-slate-600"}`}>
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white/80 border border-slate-200/60 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-[10px] font-black uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Class</th>
              <th className="px-4 py-3">Clubs</th>
              <th className="px-4 py-3">Sports</th>
              <th className="px-4 py-3">Roles</th>
              <th className="px-4 py-3">Level</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.slice(0, 300).map((r) => (
              <tr key={r.id} data-student={r.name}>
                <td className="px-4 py-2.5">
                  <div className="font-bold text-slate-700">{r.name}</div>
                  <div className="text-xs text-slate-400">{r.admissionNumber}</div>
                </td>
                <td className="px-4 py-2.5 text-slate-600">{r.className || "-"}</td>
                <td className="px-4 py-2.5 text-slate-600">{r.clubs.join(", ") || "-"}</td>
                <td className="px-4 py-2.5 text-slate-600">{r.sports.join(", ") || "-"}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{r.leadershipRoles.map((x) => { const [role, ...rest] = x.split(" - "); return `${role.charAt(0)}${role.slice(1).toLowerCase()} - ${rest.join(" - ")}`; }).join("; ") || "-"}</td>
                <td className="px-4 py-2.5">
                  <span className={`text-[10px] font-black uppercase px-2 py-1 rounded-md ${levelStyle[level(count(r))]}`}>{level(count(r))}</span>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                  {rows.length === 0 ? "No active students in this school yet." : "No students match this filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {shown.length > 300 && <p className="px-4 py-3 text-xs text-slate-500">Showing the first 300 of {shown.length}. Use search to narrow down.</p>}
      </div>
    </div>
  );
}
