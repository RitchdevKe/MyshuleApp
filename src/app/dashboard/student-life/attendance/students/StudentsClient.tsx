"use client";
import React, { useEffect, useMemo, useState } from "react";
import { Search, User, Phone, AlertTriangle, Loader2 } from "lucide-react";
import { getStudentAttendanceHistory } from "@/app/actions/student-life/attendance";

type ListStudent = { id: string; name: string; admissionNumber: string; className: string; pct: number | null; days: number };
type History = Extract<Awaited<ReturnType<typeof getStudentAttendanceHistory>>, { success: true }>["data"];

const rateCls = (rate: number | null) =>
  rate === null ? "bg-slate-50 text-slate-500" : rate >= 90 ? "bg-emerald-50 text-emerald-600" : rate >= 80 ? "bg-amber-50 text-amber-600" : "bg-rose-50 text-rose-600";
const STATUS_CLS: Record<string, string> = {
  PRESENT: "text-emerald-600 bg-emerald-50",
  LATE: "text-amber-600 bg-amber-50",
  ABSENT: "text-rose-600 bg-rose-50",
  EXCUSED: "text-sky-600 bg-sky-50",
};
const fmt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export default function StudentsClient({ students, termName, initialStudentId }: { students: ListStudent[]; termName: string; initialStudentId: string | null }) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(initialStudentId);
  const [history, setHistory] = useState<History | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!selectedId) return;
    let live = true;
    setLoading(true);
    setError("");
    getStudentAttendanceHistory(selectedId).then(res => {
      if (!live) return;
      setLoading(false);
      if (res.success) setHistory(res.data);
      else { setHistory(null); setError(res.error); }
    });
    return () => { live = false; };
  }, [selectedId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q ? students.filter(s => s.name.toLowerCase().includes(q) || s.admissionNumber.toLowerCase().includes(q) || s.className.toLowerCase().includes(q)) : students;
    return list.slice(0, 200);
  }, [students, search]);

  const h = history && history.id === selectedId ? history : null;

  return (
    <div className="p-6 h-full flex flex-col md:flex-row gap-6">
      <div className="w-full md:w-1/3 bg-white/40 backdrop-blur-md rounded-3xl border border-white/60 shadow-sm p-4 flex flex-col min-h-[500px]">
        <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-1">Find Student</h3>
        <p className="text-[11px] font-bold text-slate-400 mb-3">{students.length} active students · % = {termName || "this term"}, present or late</p>
        <div className="relative mb-4">
          <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            aria-label="Search students"
            placeholder="Search by name, ADM or class..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold focus:outline-none focus:border-indigo-500 shadow-sm"
          />
        </div>
        <div className="flex-1 overflow-y-auto space-y-2 pr-2 max-h-[620px]">
          {filtered.length === 0 ? (
            <div className="text-center text-sm font-bold text-slate-400 py-8">No students found.</div>
          ) : filtered.map(s => {
            const active = s.id === selectedId;
            return (
              <button
                type="button"
                key={s.id}
                data-student-id={s.id}
                onClick={() => setSelectedId(s.id)}
                className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center justify-between ${active ? "bg-white border-indigo-200 shadow-md ring-2 ring-indigo-500/20" : "bg-white/60 border-transparent hover:bg-white/80 hover:border-slate-200"}`}
              >
                <span className="flex items-center gap-3">
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center font-black ${active ? "bg-indigo-100 text-indigo-600" : "bg-slate-100 text-slate-500"}`}>{s.name.charAt(0)}</span>
                  <span>
                    <span className="block font-bold text-slate-800 text-sm">{s.name}</span>
                    <span className="block text-[10px] font-bold text-slate-400">{s.admissionNumber} • {s.className || "Not enrolled"}</span>
                  </span>
                </span>
                <span title={`${s.days} day(s) recorded`} className={`text-xs font-black px-2 py-1 rounded-lg ${rateCls(s.pct)}`}>{s.pct !== null ? `${s.pct}%` : "N/A"}</span>
              </button>
            );
          })}
          {students.length > 200 && filtered.length === 200 && <p className="text-[11px] font-bold text-slate-400 text-center py-2">Showing the first 200. Search to narrow down.</p>}
        </div>
      </div>

      <div className="w-full md:w-2/3 flex flex-col gap-6">
        {!selectedId ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 bg-white/30 rounded-3xl border border-white/50 min-h-[300px]">
            <Search className="w-12 h-12 mb-4 text-slate-300" />
            <p className="font-bold">Select a student to view their attendance history.</p>
          </div>
        ) : error ? (
          <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-600 p-4 rounded-xl font-bold">{error}</div>
        ) : loading || !h ? (
          <div className="flex-1 flex items-center justify-center min-h-[300px]"><Loader2 className="w-8 h-8 animate-spin text-indigo-500" /></div>
        ) : (
          <>
            <div className="bg-white/60 backdrop-blur-md border border-white rounded-3xl p-6 shadow-sm flex flex-col md:flex-row items-start gap-6">
              <div className="w-20 h-20 bg-gradient-to-br from-indigo-500 to-indigo-700 text-white rounded-3xl shadow-lg flex items-center justify-center text-3xl font-black">{h.name.charAt(0)}</div>
              <div className="flex-1 w-full">
                <div className="flex justify-between items-start gap-4">
                  <div>
                    <h2 className="text-2xl font-black text-slate-800 tracking-tight">{h.name}</h2>
                    <p className="text-sm font-bold text-indigo-600">{students.find(s => s.id === h.id)?.className || "Not enrolled"} • {h.admissionNumber}</p>
                  </div>
                  <div className="text-right">
                    <div className={`text-3xl font-black ${h.term.pct === null ? "text-slate-400" : h.term.pct >= 90 ? "text-emerald-600" : h.term.pct >= 80 ? "text-amber-600" : "text-rose-600"}`}>
                      {h.term.pct === null ? "N/A" : `${h.term.pct}%`}
                    </div>
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">{h.termName || "This term"}</div>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  {([["Days", h.term.total], ["Present", h.term.PRESENT], ["Late", h.term.LATE], ["Absent", h.term.ABSENT], ["Excused", h.term.EXCUSED]] as const).map(([l, v]) => (
                    <div key={l} className="bg-white/80 border border-slate-100 rounded-xl py-2">
                      <div className="text-lg font-black text-slate-800">{v}</div>
                      <div className="text-[10px] font-black uppercase text-slate-400">{l}</div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] font-bold text-slate-400 mt-2">All time: {h.allTime.total} day(s) recorded, {h.allTime.pct === null ? "N/A" : `${h.allTime.pct}%`} in school.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {h.parents.length ? h.parents.map(p => (
                    <div key={p.id} className="flex items-center gap-2 text-sm font-bold text-slate-600 bg-slate-100/50 px-3 py-1.5 rounded-xl border border-slate-200/50">
                      <User className="w-4 h-4 text-slate-400" /> {p.name} ({p.relationship.toLowerCase()})
                      <span className="text-slate-300 mx-1">|</span>
                      <Phone className="w-4 h-4 text-slate-400" /> <a href={`tel:${p.phone}`} className="hover:text-indigo-600">{p.phone}</a>
                    </div>
                  )) : <div className="text-sm font-bold text-slate-400">No parent details found.</div>}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white/40 backdrop-blur-md rounded-3xl border border-white/60 p-6 shadow-sm">
                <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4">Attendance History</h3>
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {h.records.length ? h.records.map(r => (
                    <div key={r.id} className="p-3 bg-white/80 border border-slate-100 rounded-xl shadow-sm">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-slate-700">{fmt(r.date)}</span>
                        <span className={`text-xs font-black uppercase tracking-wider px-3 py-1 rounded-lg ${STATUS_CLS[r.status]}`}>{r.status}</span>
                      </div>
                      <div className="text-[11px] font-bold text-slate-400 mt-1">{r.stream} · by {r.recordedBy}{r.remarks ? ` · “${r.remarks}”` : ""}</div>
                    </div>
                  )) : <div className="text-sm font-bold text-slate-400">No roll call records for this student yet.</div>}
                </div>
              </div>

              <div className="bg-amber-50/50 backdrop-blur-md rounded-3xl border border-amber-100 p-6 shadow-sm">
                <h3 className="text-sm font-black text-amber-800 uppercase tracking-wider mb-4 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" /> Attendance Patterns
                </h3>
                <div className="space-y-3">
                  {h.term.LATE >= 3 && (
                    <div className="p-4 bg-white/80 border border-amber-200 rounded-2xl text-sm font-bold text-slate-700">
                      Late <span className="text-amber-600">{h.term.LATE} times</span> this term. Review arrival time with the parent.
                    </div>
                  )}
                  {h.term.total >= 5 && h.term.pct !== null && h.term.pct < 80 && (
                    <div className="p-4 bg-white/80 border border-rose-200 rounded-2xl text-sm font-bold text-slate-700">
                      Attendance is <span className="text-rose-600">{h.term.pct}%</span>, below the 80% threshold.
                    </div>
                  )}
                  {h.records.length >= 3 && h.records.slice(0, 3).every(r => r.status === "ABSENT") && (
                    <div className="p-4 bg-white/80 border border-rose-200 rounded-2xl text-sm font-bold text-slate-700">
                      Absent at the last 3 roll calls. Call the parent or guardian.
                    </div>
                  )}
                  {!(h.term.LATE >= 3) && !(h.term.total >= 5 && (h.term.pct ?? 100) < 80) && !(h.records.length >= 3 && h.records.slice(0, 3).every(r => r.status === "ABSENT")) && (
                    <div className="p-4 bg-white/80 border border-emerald-200 rounded-2xl">
                      <p className="text-sm font-bold text-slate-700">No concerning attendance patterns detected.</p>
                      <p className="text-xs text-slate-500 mt-1 font-medium">{h.term.total ? "Attendance is regular this term." : "No roll calls recorded this term yet."}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
