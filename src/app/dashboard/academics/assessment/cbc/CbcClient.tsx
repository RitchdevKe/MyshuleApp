"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, CheckCircle2, Users, Activity, BarChart3, Pencil, Trash2, X } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { saveCbcAssessment, deleteCbcAssessment } from "@/app/actions/assessment";

type Rec = {
  id: string; studentId: string; student: string; admissionNumber: string; streamId: string; stream: string;
  subjectId: string; subject: string; academicTermId: string | null; term: string;
  strand: string; subStrand: string; indicator: string; level: number; remarks: string; assessedOn: string;
};
type Data = {
  records: Rec[];
  students: { id: string; name: string; admissionNumber: string; streamId: string }[];
  streams: { id: string; name: string }[];
  subjects: { id: string; name: string; code: string }[];
  terms: { id: string; name: string }[];
  activeTermId: string | null;
  levels: Record<number, string>;
};

const LEVEL_STYLE: Record<number, string> = {
  4: "bg-emerald-100/80 text-emerald-700 border-emerald-200",
  3: "bg-blue-100/80 text-blue-700 border-blue-200",
  2: "bg-amber-100/80 text-amber-700 border-amber-200",
  1: "bg-rose-100/80 text-rose-700 border-rose-200",
};
const LEVEL_COLOR: Record<number, string> = { 4: "#10b981", 3: "#3b82f6", 2: "#f59e0b", 1: "#f43f5e" };
const SHORT: Record<number, string> = { 4: "Exceeding", 3: "Meeting", 2: "Approaching", 1: "Below" };
const PAGE_SIZE = 15;
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function CbcClient({ data }: { data: Data }) {
  const router = useRouter();
  const [records, setRecords] = useState(data.records);
  useEffect(() => setRecords(data.records), [data.records]);
  const [search, setSearch] = useState("");
  const [streamFilter, setStreamFilter] = useState("ALL");
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [termFilter, setTermFilter] = useState(data.activeTermId || "ALL");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Rec | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const blank = { streamId: "", studentId: "", subjectId: "", academicTermId: data.activeTermId || "", strand: "", subStrand: "", indicator: "", level: 3, remarks: "", assessedOn: todayStr() };
  const [form, setForm] = useState(blank);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => records.filter((r) =>
      (streamFilter === "ALL" || r.streamId === streamFilter) &&
      (subjectFilter === "ALL" || r.subjectId === subjectFilter) &&
      (termFilter === "ALL" || r.academicTermId === termFilter) &&
      (!q || [r.student, r.admissionNumber, r.strand, r.subStrand, r.indicator].some((v) => v.toLowerCase().includes(q)))
    ),
    [records, streamFilter, subjectFilter, termFilter, q]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const count = (lv: number) => filtered.filter((r) => r.level === lv).length;
  const pct = (lv: number) => (filtered.length ? Math.round((count(lv) / filtered.length) * 100) : 0);
  const chart = [4, 3, 2, 1].map((lv) => ({ name: SHORT[lv], value: pct(lv), color: LEVEL_COLOR[lv] }));
  const formStudents = data.students.filter((s) => !form.streamId || s.streamId === form.streamId);

  const ok = (msg: string) => { setError(null); setNotice(msg); router.refresh(); };
  const fail = (msg: string) => { setNotice(null); setError(msg); };

  const openNew = () => { setEditing(null); setForm({ ...blank, streamId: streamFilter !== "ALL" ? streamFilter : "", subjectId: subjectFilter !== "ALL" ? subjectFilter : "" }); setFormError(null); setFormOpen(true); };
  const openEdit = (r: Rec) => {
    setEditing(r);
    setForm({ streamId: r.streamId, studentId: r.studentId, subjectId: r.subjectId, academicTermId: r.academicTermId || "", strand: r.strand, subStrand: r.subStrand, indicator: r.indicator, level: r.level, remarks: r.remarks, assessedOn: r.assessedOn });
    setFormError(null);
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveCbcAssessment(editing?.id || null, { ...form, academicTermId: form.academicTermId || null });
      if (!res.success) return setFormError(res.error || "Could not save the assessment.");
      const name = data.students.find((s) => s.id === form.studentId)?.name || "Learner";
      if (editing) {
        setFormOpen(false);
      } else {
        // Keep the form open on the next learner for quick class-wide entry.
        const i = formStudents.findIndex((s) => s.id === form.studentId);
        const next = formStudents[i + 1];
        if (next) setForm({ ...form, studentId: next.id, remarks: "" });
        else setFormOpen(false);
      }
      ok(`${name}: ${data.levels[form.level]} recorded for ${form.strand.trim()}.`);
    } catch {
      setFormError("Could not save the assessment. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r: Rec) => {
    if (!confirm(`Delete ${r.student}'s ${r.strand} record?`)) return;
    setBusy(true);
    try {
      const res = await deleteCbcAssessment(r.id);
      if (!res.success) return fail(res.error || "Could not delete the record.");
      setRecords((xs) => xs.filter((x) => x.id !== r.id));
      ok("Record deleted.");
    } catch {
      fail("Could not delete the record. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900";

  return (
    <div className="space-y-6">
      {error && <div role="alert" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button></div>}
      {notice && !error && <div role="status" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button></div>}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
        <div className="bg-gradient-to-br from-primary-900 to-primary-800 p-6 rounded-3xl shadow-lg text-white">
          <div className="p-3 bg-white/20 rounded-2xl w-fit mb-3"><BarChart3 className="w-6 h-6" /></div>
          <p className="text-primary-100 font-bold">Assessments</p>
          <h3 className="text-3xl font-black">{filtered.length}</h3>
        </div>
        {[
          { label: "Exceeding Expectation", value: `${pct(4)}%`, icon: CheckCircle2, tone: "bg-emerald-100 text-emerald-600" },
          { label: "Meeting Expectation", value: `${pct(3)}%`, icon: Users, tone: "bg-blue-100 text-blue-600" },
          { label: "Needs Support (AE + BE)", value: `${pct(2) + pct(1)}%`, icon: Activity, tone: "bg-amber-100 text-amber-600" },
        ].map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white/60 backdrop-blur-xl p-6 rounded-3xl border border-white/60 shadow-lg">
              <div className={`p-3 rounded-2xl w-fit mb-3 ${c.tone}`}><Icon className="w-6 h-6" /></div>
              <p className="text-sm font-bold text-slate-500">{c.label}</p>
              <h3 className="text-3xl font-black text-slate-800">{c.value}</h3>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white/60 backdrop-blur-xl border border-white/60 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[400px]">
          <div className="p-5 border-b border-slate-200/60 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search learners or strands..." aria-label="Search CBC records" className="pl-9 pr-3 py-2 text-sm font-semibold bg-white/80 border border-slate-200 rounded-xl w-52" />
              </div>
              <select aria-label="Stream filter" value={streamFilter} onChange={(e) => { setStreamFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl"><option value="ALL">All streams</option>{data.streams.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <select aria-label="Learning area filter" value={subjectFilter} onChange={(e) => { setSubjectFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl"><option value="ALL">All learning areas</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <select aria-label="Term filter" value={termFilter} onChange={(e) => { setTermFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl"><option value="ALL">All terms</option>{data.terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            </div>
            <button onClick={openNew} disabled={data.students.length === 0} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 shadow-sm disabled:opacity-50"><Plus className="w-4 h-4" /> Record</button>
          </div>
          <div className="flex-1 overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50/50 text-[10px] uppercase font-black text-slate-500 border-b border-slate-200/60 tracking-wider">
                <tr><th className="px-5 py-4">Learner</th><th className="px-5 py-4">Learning Area · Strand</th><th className="px-5 py-4">Level</th><th className="px-5 py-4">Date</th><th className="px-5 py-4 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-white/80">
                    <td className="px-5 py-3"><p className="font-bold text-slate-800">{r.student}</p><p className="text-xs font-bold text-slate-400">{r.admissionNumber}{r.stream ? ` · ${r.stream}` : ""}</p></td>
                    <td className="px-5 py-3"><p className="font-bold text-slate-700">{r.subject} · {r.strand}</p><p className="text-[11px] font-bold text-slate-500">{[r.subStrand, r.indicator].filter(Boolean).join(" — ")}</p></td>
                    <td className="px-5 py-3"><span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold border ${LEVEL_STYLE[r.level]}`}>{r.level === 4 && <CheckCircle2 className="w-3 h-3" />}{data.levels[r.level]}</span></td>
                    <td className="px-5 py-3 font-semibold whitespace-nowrap">{r.assessedOn}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => openEdit(r)} aria-label={`Edit ${r.student} ${r.strand}`} className="p-1.5 text-slate-500 hover:text-primary-900 hover:bg-slate-100 rounded-lg"><Pencil className="w-4 h-4" /></button>
                        <button onClick={() => remove(r)} disabled={busy} aria-label={`Delete ${r.student} ${r.strand}`} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="py-14 text-center text-sm font-bold text-slate-500">{records.length ? "No records match these filters." : data.students.length ? "No CBC assessments recorded yet." : "No learners are enrolled this year, so there is no one to assess yet."}</p>}
          </div>
          <div className="p-4 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold text-slate-500 bg-white/40">
            <span>Showing {rows.length} of {filtered.length} · Page {currentPage} of {pageCount}</span>
            <div className="flex gap-1">
              <button onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg disabled:opacity-40">Prev</button>
              <button onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg disabled:opacity-40">Next</button>
            </div>
          </div>
        </div>

        <div className="bg-white/60 backdrop-blur-xl rounded-3xl border border-white/60 shadow-lg p-6 flex flex-col min-h-[320px]">
          <h3 className="text-sm font-extrabold text-slate-800 uppercase tracking-widest">Level Distribution</h3>
          <p className="text-xs font-bold text-slate-400 mt-1 mb-4">Records matching the filters</p>
          {filtered.length === 0 ? <p className="text-sm font-bold text-slate-400 m-auto">No data yet</p> : (
            <div className="flex-1 min-h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 0, right: 0, left: -20, bottom: 0 }} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                  <XAxis type="number" hide domain={[0, 100]} />
                  <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 11, fontWeight: 700 }} width={90} />
                  <Tooltip cursor={{ fill: "#f8fafc" }} formatter={(v) => [`${v}%`, "Share"]} />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={24}>{chart.map((c) => <Cell key={c.name} fill={c.color} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-800">{editing ? "Edit Assessment" : "Record CBC Assessment"}</h3>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div className="grid grid-cols-2 gap-3">
                <div><label htmlFor="cb-stream" className="block text-xs font-bold text-slate-700 mb-1">Stream</label><select id="cb-stream" value={form.streamId} onChange={(e) => setForm({ ...form, streamId: e.target.value, studentId: "" })} className={field}><option value="">All streams</option>{data.streams.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label htmlFor="cb-student" className="block text-xs font-bold text-slate-700 mb-1">Learner</label><select id="cb-student" required value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className={field}><option value="">Select...</option>{formStudents.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.admissionNumber})</option>)}</select></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label htmlFor="cb-subject" className="block text-xs font-bold text-slate-700 mb-1">Learning Area</label><select id="cb-subject" required value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className={field}><option value="">Select...</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label htmlFor="cb-term" className="block text-xs font-bold text-slate-700 mb-1">Term</label><select id="cb-term" value={form.academicTermId} onChange={(e) => setForm({ ...form, academicTermId: e.target.value })} className={field}><option value="">No term</option>{data.terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label htmlFor="cb-strand" className="block text-xs font-bold text-slate-700 mb-1">Strand</label><input id="cb-strand" required maxLength={200} value={form.strand} onChange={(e) => setForm({ ...form, strand: e.target.value })} className={field} placeholder="e.g. Numbers" /></div>
                <div><label htmlFor="cb-sub" className="block text-xs font-bold text-slate-700 mb-1">Sub-strand</label><input id="cb-sub" maxLength={200} value={form.subStrand} onChange={(e) => setForm({ ...form, subStrand: e.target.value })} className={field} placeholder="e.g. Fractions" /></div>
              </div>
              <div><label htmlFor="cb-ind" className="block text-xs font-bold text-slate-700 mb-1">Indicator <span className="font-medium text-slate-400">(optional)</span></label><input id="cb-ind" maxLength={500} value={form.indicator} onChange={(e) => setForm({ ...form, indicator: e.target.value })} className={field} placeholder="e.g. Identifies halves and quarters" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label htmlFor="cb-level" className="block text-xs font-bold text-slate-700 mb-1">Achievement Level</label><select id="cb-level" value={form.level} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })} className={field}>{[4, 3, 2, 1].map((lv) => <option key={lv} value={lv}>{data.levels[lv]}</option>)}</select></div>
                <div><label htmlFor="cb-date" className="block text-xs font-bold text-slate-700 mb-1">Date</label><input id="cb-date" type="date" required max={todayStr()} value={form.assessedOn} onChange={(e) => setForm({ ...form, assessedOn: e.target.value })} className={field} /></div>
              </div>
              <div><label htmlFor="cb-rem" className="block text-xs font-bold text-slate-700 mb-1">Remarks <span className="font-medium text-slate-400">(optional)</span></label><textarea id="cb-rem" rows={2} maxLength={1000} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={field} /></div>
              {!editing && <p className="text-[11px] font-bold text-slate-400">After saving, the form moves to the next learner in the stream so you can assess the whole class.</p>}
              <div className="pt-2 flex justify-end gap-3">
                <button type="button" onClick={() => setFormOpen(false)} className="px-5 py-2 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl">{editing ? "Cancel" : "Done"}</button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{busy ? "Saving..." : editing ? "Update Record" : "Save Record"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
