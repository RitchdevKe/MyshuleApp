"use client";

import React, { useState } from "react";
import { Download, Users, Vote } from "lucide-react";

type ReportData = {
  metrics: { totalPositions: number; filledPct: number | null; femalePct: number | null; leaders: number; activeStudents: number; avgTurnout: number | null; completedElections: number };
  turnout: { title: string; date: string; status: string; pct: number }[];
  grades: { label: string; count: number; pct: number }[];
  roster: { title: string; category: string; term: string; status: string; holder: string; admissionNumber: string; className: string; supervisor: string }[];
};

const COLORS = ["bg-emerald-500", "bg-teal-500", "bg-cyan-500", "bg-sky-500", "bg-indigo-500", "bg-violet-500"];

function csvCell(v: string) {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export default function ReportsClient({ data }: { data: ReportData }) {
  const [range, setRange] = useState("5");
  const [notice, setNotice] = useState<string | null>(null);
  const { metrics } = data;

  const handleExport = () => {
    if (!data.roster.length) { setNotice("There are no positions to export yet."); return; }
    const header = ["Position", "Category", "Term", "Status", "Holder", "Admission No", "Class", "Supervisor"];
    const lines = [header, ...data.roster.map((r) => [r.title, r.category, r.term, r.status, r.holder, r.admissionNumber, r.className, r.supervisor])]
      .map((row) => row.map(csvCell).join(","));
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `leadership-roster-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${data.roster.length} position(s) to CSV.`);
  };

  const cards = [
    { label: "Avg Election Turnout", value: metrics.avgTurnout === null ? "—" : `${metrics.avgTurnout}%`, sub: `${metrics.completedElections} closed election(s)` },
    { label: "Positions Filled", value: metrics.filledPct === null ? "—" : `${metrics.filledPct}%`, sub: `${metrics.totalPositions} position(s)` },
    { label: "Female Leaders", value: metrics.femalePct === null ? "—" : `${metrics.femalePct}%`, sub: `of ${metrics.leaders} leader(s)` },
    { label: "Students in Leadership", value: String(metrics.leaders), sub: `of ${metrics.activeStudents} active students` },
  ];

  const turnout = data.turnout.slice(-Number(range));

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-lg font-black text-slate-800">Leadership Analytics</h2>
          <p className="text-sm text-slate-500 font-medium">Figures are calculated from this school&apos;s positions and elections.</p>
        </div>
        <button onClick={handleExport} className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors shadow-sm">
          <Download className="w-4 h-4" /> Export Roster (CSV)
        </button>
      </div>
      {notice && <div role="status" className="mb-6 px-4 py-3 rounded-xl border border-green-200 bg-green-50 text-sm font-medium text-green-800">{notice}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {cards.map((m) => (
          <div key={m.label} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{m.label}</div>
            <div className="text-3xl font-black text-slate-800">{m.value}</div>
            <div className="text-xs text-slate-400 font-medium mt-1">{m.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h3 className="font-bold text-slate-800 flex items-center gap-2"><Vote className="w-5 h-5 text-indigo-500" /> Election Turnout</h3>
            <select value={range} onChange={(e) => setRange(e.target.value)} className="bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 rounded-lg px-2 py-1 outline-none cursor-pointer">
              <option value="5">Last 5 elections</option>
              <option value="10">Last 10 elections</option>
            </select>
          </div>
          {turnout.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-slate-400">No elections yet.</div>
          ) : (
            <div className="h-48 flex items-end justify-between gap-2 px-4">
              {turnout.map((t, i) => (
                <div key={i} className="w-full flex flex-col justify-end items-center gap-2 h-full" title={`${t.title}: ${t.pct}%`}>
                  <div className="text-[10px] font-bold text-slate-600">{t.pct}%</div>
                  <div className="w-full bg-indigo-100 rounded-t-lg h-full flex items-end">
                    <div className="w-full bg-indigo-500 rounded-t-lg" style={{ height: `${t.pct}%` }} />
                  </div>
                  <div className="text-[10px] font-bold text-slate-500 truncate max-w-full">{t.title}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col">
          <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-6"><Users className="w-5 h-5 text-emerald-500" /> Grade Representation</h3>
          {data.grades.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">No student leaders assigned yet.</div>
          ) : (
            <div className="flex-1 flex flex-col justify-center gap-4">
              {data.grades.map((g, i) => (
                <div key={g.label}>
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className="text-slate-600">{g.label}</span>
                    <span className="text-slate-800">{g.count} ({g.pct}%)</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div className={`${COLORS[i % COLORS.length]} h-2 rounded-full`} style={{ width: `${g.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
