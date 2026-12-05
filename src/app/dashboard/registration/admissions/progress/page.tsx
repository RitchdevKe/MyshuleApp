'use client';

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Search, TrendingUp, TrendingDown, CheckCircle2, Clock, Undo2, X, ArrowRight, Users,
} from "lucide-react";
import { getStudentProgress, promoteStudents, undoPromotion } from "@/app/actions/progress";

type Row = {
  studentId: string; admissionNumber: string; name: string; fromClassId: string; from: string; to: string;
  status: "Promoted" | "Pending" | "Repeat"; score: number | null; grade: string | null; exam: string | null;
};
type ClassOpt = { id: string; name: string; streams: { id: string; name: string }[] };

const statusConfig: Record<string, { pill: string; icon: React.ElementType }> = {
  Promoted: { pill: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: CheckCircle2 },
  Pending:  { pill: "bg-amber-50 text-amber-700 border-amber-200",       icon: Clock },
  Repeat:   { pill: "bg-rose-50 text-rose-700 border-rose-200",          icon: TrendingDown },
};

const gradeColor = (g: string) => {
  if (g.startsWith("A") || g.startsWith("E")) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (g.startsWith("B") || g.startsWith("M")) return "bg-sky-50 text-sky-700 border-sky-200";
  if (g.startsWith("C") || g.startsWith("AP")) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
};

const field = "w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-500";

export default function ProgressPage() {
  const [search, setSearch]   = useState("");
  const [statusF, setStatusF] = useState("All");
  const [classF, setClassF]   = useState("All");
  const [rows, setRows]       = useState<Row[]>([]);
  const [classes, setClasses] = useState<ClassOpt[]>([]);
  const [years, setYears]     = useState<{ current: string | null; next: string | null }>({ current: null, next: null });
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState("");
  const [notice, setNotice]   = useState("");

  // Promote modal: either one student, or every pending student of a class.
  const [modal, setModal] = useState<null | { mode: "one"; row: Row } | { mode: "class" }>(null);
  const [fromClassId, setFromClassId] = useState("");
  const [toClassId, setToClassId] = useState("");
  const [toStreamId, setToStreamId] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = async () => {
    const res = await getStudentProgress();
    setLoading(false);
    if (!res.success) { setError(res.error || "Failed to load progress."); return; }
    setRows(res.data as Row[]);
    setClasses(res.classes as ClassOpt[]);
    setYears({ current: res.currentYear?.name || null, next: res.nextYear?.name || null });
  };

  useEffect(() => { load(); }, []);

  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(""), 5000); };

  const streamsFor = (id: string) => classes.find(c => c.id === id)?.streams || [];

  const openOne = (row: Row) => {
    setFormError("");
    setModal({ mode: "one", row });
    setToClassId(""); setToStreamId("");
  };
  const openClass = () => {
    setFormError("");
    setModal({ mode: "class" });
    setFromClassId(""); setToClassId(""); setToStreamId("");
  };

  const classPending = useMemo(
    () => rows.filter(r => r.fromClassId === fromClassId && r.status === "Pending"),
    [rows, fromClassId],
  );

  const handlePromote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    const ids = modal.mode === "one" ? [modal.row.studentId] : classPending.map(r => r.studentId);
    if (ids.length === 0) { setFormError("No pending students in that class."); return; }
    if (!toStreamId) { setFormError("Select the class and stream to move into."); return; }
    setSaving(true);
    setFormError("");
    const res = await promoteStudents(ids, toStreamId);
    setSaving(false);
    if (!res.success) { setFormError(res.error || "Failed to promote."); return; }
    setModal(null);
    flash(`${res.count} student${res.count === 1 ? "" : "s"} placed for ${res.year}.`);
    load();
  };

  const handleUndo = async (row: Row) => {
    if (!confirm(`Undo the ${years.next} placement for ${row.name}?`)) return;
    const res = await undoPromotion(row.studentId);
    if (!res.success) { setError(res.error || "Failed to undo."); return; }
    setError("");
    flash(`${row.name} is pending again.`);
    load();
  };

  const filtered = rows.filter(r => {
    const q = search.trim().toLowerCase();
    const matchSearch = !q || r.name.toLowerCase().includes(q) || r.admissionNumber.toLowerCase().includes(q);
    const matchStatus = statusF === "All" || r.status === statusF;
    const matchClass  = classF === "All" || r.fromClassId === classF || (classF === "none" && !r.fromClassId);
    return matchSearch && matchStatus && matchClass;
  });

  const counts = {
    Promoted: rows.filter(r => r.status === "Promoted").length,
    Pending:  rows.filter(r => r.status === "Pending").length,
    Repeat:   rows.filter(r => r.status === "Repeat").length,
  };

  const visible = filtered.slice(0, 200);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: `Promoted to ${years.next || "next year"}`, value: counts.Promoted, icon: TrendingUp,   color: "from-emerald-500 to-teal-600" },
          { label: "Pending Placement",   value: counts.Pending,  icon: Clock,         color: "from-amber-500 to-orange-500" },
          { label: "Repeating Class",     value: counts.Repeat,   icon: TrendingDown, color: "from-rose-500 to-red-600" },
        ].map(c => {
          const Icon = c.icon;
          return (
            <div key={c.label} className={`bg-gradient-to-br ${c.color} rounded-2xl p-4 text-white shadow-md flex items-center gap-3`}>
              <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
                <Icon className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-white/80 text-xs font-black uppercase tracking-wider">{c.label}</p>
                <p className="text-2xl font-black mt-0.5 leading-none">{c.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      {!loading && !years.next && (
        <div role="status" className="px-4 py-3 rounded-2xl border border-amber-200 bg-amber-50 text-sm font-bold text-amber-800">
          Promotions place students into next year&apos;s classes. There is no academic year after {years.current || "the current one"} yet —{" "}
          <Link href="/dashboard/registration/school-structure/academic" className="underline">create it under School Structure → Academic Years</Link>.
        </div>
      )}

      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col">
        <div className="p-5 border-b border-slate-100 bg-white/80 flex flex-wrap items-center justify-between gap-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              aria-label="Search students"
              placeholder="Search student or Adm No..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:bg-white w-72"
            />
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <select aria-label="Filter by current class" value={classF} onChange={e => setClassF(e.target.value)} className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700">
              <option value="All">All classes</option>
              {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="none">Unassigned</option>
            </select>
            <select aria-label="Filter by status" value={statusF} onChange={e => setStatusF(e.target.value)} className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700">
              {["All", "Pending", "Promoted", "Repeat"].map(st => <option key={st} value={st}>{st === "All" ? "All statuses" : st}</option>)}
            </select>
            <button
              onClick={openClass}
              disabled={!years.next}
              className="flex items-center gap-2 px-4 py-2.5 bg-primary-900 hover:bg-primary-800 text-white text-sm font-black rounded-xl shadow-md disabled:opacity-50"
            >
              <Users className="w-4 h-4" /> Promote a Class
            </button>
          </div>
        </div>

        {(error || notice) && (
          <div role={error ? "alert" : "status"} className={`px-5 py-2.5 text-sm font-bold border-b ${error ? "bg-red-50 text-red-700 border-red-100" : "bg-emerald-50 text-emerald-700 border-emerald-100"}`}>
            {error || notice}
          </div>
        )}

        <div className="overflow-x-auto min-h-[300px]">
          {loading ? (
            <div className="p-8 text-center text-slate-500 text-sm font-bold">Loading...</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Student</th>
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">{years.current || "Current"} → {years.next || "Next"}</th>
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Latest Result</th>
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                  <th className="px-5 py-4 w-32"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map(r => {
                  const cfg = statusConfig[r.status];
                  const SIcon = cfg.icon;
                  return (
                    <tr key={r.studentId} className="hover:bg-slate-50/50">
                      <td className="px-5 py-3">
                        <p className="font-bold text-sm text-slate-800">{r.name}</p>
                        <p className="text-[10px] font-bold text-slate-400">{r.admissionNumber}</p>
                      </td>
                      <td className="px-5 py-3 text-xs font-bold text-slate-600">
                        <span>{r.from}</span>
                        <ArrowRight className="w-3 h-3 inline mx-1.5 text-slate-400" />
                        <span className={r.to ? "text-slate-800" : "text-slate-400"}>{r.to || "Not placed"}</span>
                      </td>
                      <td className="px-5 py-3">
                        {r.grade ? (
                          <span className={`text-[11px] font-black px-2 py-0.5 rounded border ${gradeColor(r.grade)}`}>
                            {r.grade}{r.score !== null ? ` · ${r.score}%` : ""}
                          </span>
                        ) : <span className="text-[11px] font-bold text-slate-400">No results yet</span>}
                        {r.exam && <p className="text-[10px] text-slate-400 mt-0.5">{r.exam}</p>}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-black ${cfg.pill}`}>
                          <SIcon className="w-3.5 h-3.5" /> {r.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openOne(r)}
                            disabled={!years.next}
                            aria-label={`${r.status === "Pending" ? "Promote" : "Change placement for"} ${r.name}`}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-black text-primary-700 bg-primary-50 border border-primary-100 hover:bg-primary-100 disabled:opacity-40"
                          >
                            {r.status === "Pending" ? "Promote" : "Change"}
                          </button>
                          {r.status !== "Pending" && (
                            <button onClick={() => handleUndo(r)} aria-label={`Undo placement for ${r.name}`} title="Undo placement" className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50">
                              <Undo2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={5} className="px-5 py-12 text-center text-slate-500 text-sm font-bold">No students match your filters.</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-5 py-3 border-t border-slate-100 text-xs font-bold text-slate-500 bg-slate-50/60">
          Showing {visible.length} of {filtered.length} students{filtered.length > visible.length ? " — narrow with search or filters to see the rest" : ""}
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <form onSubmit={handlePromote} className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h2 className="text-lg font-black text-slate-800">
                {modal.mode === "one" ? `Place ${modal.row.name} for ${years.next}` : `Promote a class to ${years.next}`}
              </h2>
              <button type="button" onClick={() => setModal(null)} aria-label="Close" className="p-2 text-slate-400 hover:text-slate-600 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              {formError && <p role="alert" className="text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{formError}</p>}
              {modal.mode === "one" ? (
                <p className="text-sm text-slate-600">Currently in <strong>{modal.row.from}</strong>. Choosing the same class means the student repeats.</p>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">From class ({years.current})</label>
                  <select aria-label="From class" value={fromClassId} onChange={e => setFromClassId(e.target.value)} className={field} required>
                    <option value="">Select class...</option>
                    {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  {fromClassId && <p className="text-[11px] font-bold text-slate-500">{classPending.length} pending student{classPending.length === 1 ? "" : "s"} will be moved.</p>}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">To class</label>
                  <select aria-label="To class" value={toClassId} onChange={e => { setToClassId(e.target.value); setToStreamId(""); }} className={field} required>
                    <option value="">Select...</option>
                    {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Stream</label>
                  <select aria-label="To stream" value={toStreamId} onChange={e => setToStreamId(e.target.value)} className={field} disabled={!toClassId} required>
                    <option value="">{toClassId ? "Select..." : "Class first"}</option>
                    {streamsFor(toClassId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-3">
              <button type="button" onClick={() => setModal(null)} className="px-5 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-200">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50">
                {saving ? "Saving..." : "Confirm"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
