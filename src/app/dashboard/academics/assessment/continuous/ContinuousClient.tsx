"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, Calendar, Clock, BookOpen, FileText, Pencil, Trash2, X, ClipboardEdit } from "lucide-react";
import { createExam, updateExam, deleteExam } from "@/app/actions/curriculum";
import { getExamMarksheet, saveExamMarks } from "@/app/actions/assessment";

type Exam = {
  id: string; name: string; category: string; status: string; academicTermId: string; term: string;
  startDate: string; endDate: string; classId: string | null; className: string; subjectId: string | null; subject: string;
  results: number; reportCards: number; avgScore: number | null;
};
type Data = {
  exams: Exam[];
  terms: { id: string; name: string; startDate: string; endDate: string; active: boolean }[];
  classes: { id: string; name: string }[];
  streams: { id: string; classId: string; name: string }[];
  subjects: { id: string; name: string; code: string }[];
  activeTermId: string | null;
};
type MarkRow = { studentId: string; admissionNumber: string; name: string; score: number | string | null; remarks: string; grade: string };

const CATEGORIES = ["Main Exam", "CAT", "Quiz", "Mock"];
const STATUSES = ["Draft", "Scheduled", "Marking", "Published"];
const STATUS_STYLE: Record<string, string> = {
  Draft: "bg-slate-100/80 text-slate-700 border-slate-200",
  Scheduled: "bg-blue-100/80 text-blue-700 border-blue-200",
  Marking: "bg-amber-100/80 text-amber-700 border-amber-200",
  Published: "bg-emerald-100/80 text-emerald-700 border-emerald-200",
};
const PAGE_SIZE = 15;
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function ContinuousClient({ data }: { data: Data }) {
  const router = useRouter();
  const [exams, setExams] = useState(data.exams);
  useEffect(() => setExams(data.exams), [data.exams]);
  const [search, setSearch] = useState("");
  const [termFilter, setTermFilter] = useState(data.activeTermId || "ALL");
  const [catFilter, setCatFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Exam | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const defaultTerm = data.activeTermId || data.terms[data.terms.length - 1]?.id || "";
  const blank = { name: "", category: "CAT", academicTermId: defaultTerm, startDate: "", endDate: "", classId: "", subjectId: "", status: "Draft" };
  const [form, setForm] = useState(blank);

  // Marks entry
  const [marking, setMarking] = useState<Exam | null>(null);
  const [mStream, setMStream] = useState("");
  const [mSubject, setMSubject] = useState("");
  const [marks, setMarks] = useState<MarkRow[] | null>(null);
  const [locked, setLocked] = useState(false);
  const [marksError, setMarksError] = useState<string | null>(null);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => exams.filter((e) =>
      (termFilter === "ALL" || e.academicTermId === termFilter) &&
      (catFilter === "ALL" || e.category === catFilter) &&
      (statusFilter === "ALL" || e.status === statusFilter) &&
      (!q || [e.name, e.className, e.subject].some((v) => v.toLowerCase().includes(q)))
    ),
    [exams, termFilter, catFilter, statusFilter, q]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const term = data.terms.find((t) => t.id === form.academicTermId);

  const today = todayStr();
  const scored = filtered.filter((e) => e.avgScore !== null);
  const avg = scored.length ? (scored.reduce((n, e) => n + (e.avgScore || 0), 0) / scored.length).toFixed(1) : null;
  const upcoming = [...filtered].filter((e) => e.startDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const daysTo = upcoming ? Math.round((new Date(`${upcoming.startDate}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000) : 0;

  const ok = (msg: string) => { setError(null); setNotice(msg); router.refresh(); };
  const fail = (msg: string) => { setNotice(null); setError(msg); };

  const openNew = () => { setEditing(null); setForm(blank); setFormError(null); setFormOpen(true); };
  const openEdit = (e: Exam) => {
    setEditing(e);
    setForm({ name: e.name, category: e.category, academicTermId: e.academicTermId, startDate: e.startDate, endDate: e.endDate, classId: e.classId || "", subjectId: e.subjectId || "", status: e.status });
    setFormError(null);
    setFormOpen(true);
  };

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const input = { ...form, classId: form.classId || null, subjectId: form.subjectId || null };
      const res = editing ? await updateExam(editing.id, input) : await createExam(input);
      if (!res.success) return setFormError(res.error || "Could not save the assessment.");
      setFormOpen(false);
      ok(`${form.name.trim()} ${editing ? "updated" : "created"}.`);
    } catch {
      setFormError("Could not save the assessment. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (e: Exam) => {
    if (!confirm(`Delete ${e.name}?`)) return;
    setBusy(true);
    try {
      const res = await deleteExam(e.id);
      if (!res.success) return fail(res.error || "Could not delete the assessment.");
      setExams((xs) => xs.filter((x) => x.id !== e.id));
      ok(`${e.name} deleted.`);
    } catch {
      fail("Could not delete the assessment. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const streamsFor = (e: Exam | null) => data.streams.filter((s) => !e?.classId || s.classId === e.classId);
  const openMarks = (e: Exam) => {
    setMarking(e);
    setMStream(streamsFor(e)[0]?.id || "");
    setMSubject(e.subjectId || "");
    setMarks(null);
    setMarksError(null);
  };
  // Load the class list whenever the stream or subject changes.
  useEffect(() => {
    if (!marking || !mStream || !mSubject) { setMarks(null); return; }
    let live = true;
    setMarks(null);
    setMarksError(null);
    getExamMarksheet(marking.id, mStream, mSubject)
      .then((res) => {
        if (!live) return;
        if (!res.success) { setMarksError(res.error); return; }
        setLocked(res.locked);
        setMarks(res.rows.map((r) => ({ ...r, score: r.score ?? "" })));
      })
      .catch(() => live && setMarksError("Could not load the class list. Check your connection and try again."));
    return () => { live = false; };
  }, [marking, mStream, mSubject]);

  const setMark = (i: number, patch: Partial<MarkRow>) => setMarks((m) => (m ? m.map((r, j) => (j === i ? { ...r, ...patch } : r)) : m));
  const saveMarks = async () => {
    if (!marking || !marks) return;
    setBusy(true);
    setMarksError(null);
    try {
      const res = await saveExamMarks(marking.id, mSubject, marks.map((m) => ({ studentId: m.studentId, score: m.score, remarks: m.remarks })));
      if (!res.success) return setMarksError(res.error || "Could not save the marks.");
      const stream = data.streams.find((s) => s.id === mStream)?.name;
      setMarking(null);
      ok(`Marks saved for ${marking.name} (${stream}): ${res.count} learner(s).`);
    } catch {
      setMarksError("Could not save the marks. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500";

  return (
    <div className="space-y-5">
      {error && <div role="alert" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button></div>}
      {notice && !error && <div role="status" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button></div>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white/60 backdrop-blur-xl p-6 rounded-3xl border border-white/60 shadow-lg">
          <div className="p-3 bg-primary-100 text-primary-900 rounded-2xl w-fit mb-3"><FileText className="w-6 h-6" /></div>
          <p className="text-sm font-bold text-slate-500">Assessments {termFilter !== "ALL" ? "this term" : ""}</p>
          <h3 className="text-3xl font-black text-slate-800">{filtered.length}</h3>
        </div>
        <div className="bg-white/60 backdrop-blur-xl p-6 rounded-3xl border border-white/60 shadow-lg">
          <div className="p-3 bg-blue-100 text-blue-600 rounded-2xl w-fit mb-3"><BookOpen className="w-6 h-6" /></div>
          <p className="text-sm font-bold text-slate-500">Average Score</p>
          <h3 className="text-3xl font-black text-slate-800">{avg !== null ? `${avg}%` : "—"}</h3>
          {avg === null && <p className="text-xs font-bold text-slate-400">No marks entered yet</p>}
        </div>
        <div className="bg-white/60 backdrop-blur-xl p-6 rounded-3xl border border-white/60 shadow-lg">
          <div className="p-3 bg-amber-100 text-amber-600 rounded-2xl w-fit mb-3"><Clock className="w-6 h-6" /></div>
          <p className="text-sm font-bold text-slate-500">Next Up</p>
          <h3 className="text-xl font-black text-slate-800 truncate" title={upcoming?.name}>{upcoming ? upcoming.name : "None scheduled"}</h3>
          {upcoming && <p className="text-xs font-bold text-amber-600 mt-1">{daysTo === 0 ? "Starts today" : `In ${daysTo} day${daysTo === 1 ? "" : "s"}`}</p>}
        </div>
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/60 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[400px]">
        <div className="p-5 border-b border-slate-200/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search exams & CATs..." aria-label="Search assessments" className="pl-9 pr-4 py-2 text-sm font-semibold bg-white/80 border border-slate-200 rounded-xl w-56" />
            </div>
            <select aria-label="Term filter" value={termFilter} onChange={(e) => { setTermFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All terms</option>
              {data.terms.map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? " (current)" : ""}</option>)}
            </select>
            <select aria-label="Category filter" value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All types</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Status filter" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All statuses</option>{STATUSES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 shadow-sm"><Plus className="w-4 h-4" /> New Assessment</button>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50/50 text-[10px] uppercase font-black text-slate-500 border-b border-slate-200/60 tracking-wider">
              <tr><th className="px-6 py-4">Assessment</th><th className="px-6 py-4">Type</th><th className="px-6 py-4">Class · Subject</th><th className="px-6 py-4">Dates</th><th className="px-6 py-4">Marks</th><th className="px-6 py-4">Status</th><th className="px-6 py-4 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {rows.map((e) => (
                <tr key={e.id} className="hover:bg-white/80">
                  <td className="px-6 py-4"><p className="font-bold text-slate-800">{e.name}</p><p className="text-xs font-bold text-slate-400">{e.term}</p></td>
                  <td className="px-6 py-4 font-bold text-slate-700">{e.category}</td>
                  <td className="px-6 py-4 font-bold text-slate-700">{e.className || "All classes"} · {e.subject || "All subjects"}</td>
                  <td className="px-6 py-4"><span className="flex items-center gap-1.5 font-bold text-slate-600 whitespace-nowrap"><Calendar className="w-4 h-4 text-slate-400" />{e.startDate}{e.endDate !== e.startDate ? ` → ${e.endDate}` : ""}</span></td>
                  <td className="px-6 py-4"><p className="font-black text-slate-800">{e.avgScore !== null ? `${e.avgScore.toFixed(1)}%` : "—"}</p><p className="text-[11px] font-bold text-slate-400">{e.results} entered</p></td>
                  <td className="px-6 py-4"><span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold border ${STATUS_STYLE[e.status] || STATUS_STYLE.Draft}`}>{e.status}</span></td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openMarks(e)} aria-label={`Enter marks for ${e.name}`} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg"><ClipboardEdit className="w-4 h-4" /></button>
                      <button onClick={() => openEdit(e)} aria-label={`Edit ${e.name}`} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => remove(e)} disabled={busy} aria-label={`Delete ${e.name}`} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-14 text-center text-sm font-bold text-slate-500">{exams.length ? "No assessments match these filters." : "No assessments yet. Create the first one."}</p>}
        </div>
        <div className="p-4 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold text-slate-500 bg-white/40">
          <span>Showing {rows.length} of {filtered.length} · Page {currentPage} of {pageCount}</span>
          <div className="flex gap-1">
            <button onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg disabled:opacity-40">Prev</button>
            <button onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800">{editing ? "Edit Assessment" : "New Assessment"}</h2>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div><label htmlFor="ca-name" className="block text-sm font-bold text-slate-700 mb-1">Name</label><input id="ca-name" required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} placeholder="e.g. Mathematics CAT 1" /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="ca-type" className="block text-sm font-bold text-slate-700 mb-1">Type</label><select id="ca-type" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={field}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                <div><label htmlFor="ca-term" className="block text-sm font-bold text-slate-700 mb-1">Term</label><select id="ca-term" required value={form.academicTermId} onChange={(e) => setForm({ ...form, academicTermId: e.target.value })} className={field}><option value="">Select...</option>{data.terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="ca-start" className="block text-sm font-bold text-slate-700 mb-1">Start date</label><input id="ca-start" type="date" required min={term?.startDate} max={term?.endDate} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: form.endDate || e.target.value })} className={field} /></div>
                <div><label htmlFor="ca-end" className="block text-sm font-bold text-slate-700 mb-1">End date</label><input id="ca-end" type="date" required min={form.startDate || term?.startDate} max={term?.endDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className={field} /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="ca-class" className="block text-sm font-bold text-slate-700 mb-1">Class</label><select id="ca-class" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className={field}><option value="">All classes</option>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                <div><label htmlFor="ca-subject" className="block text-sm font-bold text-slate-700 mb-1">Subject</label><select id="ca-subject" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className={field}><option value="">All subjects</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              </div>
              <div><label htmlFor="ca-status" className="block text-sm font-bold text-slate-700 mb-1">Status</label><select id="ca-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={field}>{STATUSES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                <p className="mt-1 text-[11px] font-bold text-slate-400">Published results are locked for editing.</p></div>
              <div className="pt-2 flex justify-end gap-3">
                <button type="button" onClick={() => setFormOpen(false)} className="px-5 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{busy ? "Saving..." : editing ? "Save Changes" : "Create Assessment"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {marking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div><h2 className="text-lg font-black text-slate-800">Marks: {marking.name}</h2><p className="text-xs font-bold text-slate-500">{marking.category} · {marking.term} · scores are percentages (0-100)</p></div>
              <button onClick={() => setMarking(null)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 pt-4 grid grid-cols-2 gap-3">
              <div><label htmlFor="mk-stream" className="block text-xs font-bold text-slate-500 mb-1">Class stream</label><select id="mk-stream" value={mStream} onChange={(e) => setMStream(e.target.value)} className={field}>{streamsFor(marking).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              <div><label htmlFor="mk-subject" className="block text-xs font-bold text-slate-500 mb-1">Subject</label><select id="mk-subject" value={mSubject} disabled={!!marking.subjectId} onChange={(e) => setMSubject(e.target.value)} className={field}><option value="">Select...</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            </div>
            <div className="p-6 overflow-y-auto">
              {marksError && <div role="alert" className="mb-3 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{marksError}</div>}
              {locked && <p className="mb-3 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800">Results are published, so marks are read-only. Set the status back to Marking to change them.</p>}
              {!mSubject ? <p className="text-sm font-bold text-slate-500">Choose the subject to enter marks.</p>
                : !marks ? (!marksError && <p className="text-sm font-bold text-slate-500">Loading class list...</p>)
                : marks.length === 0 ? <p className="text-sm font-bold text-slate-500">No learners are enrolled in this stream for that year.</p>
                : (
                  <table className="w-full text-sm">
                    <thead><tr className="text-[11px] font-black uppercase tracking-wider text-slate-400 text-left"><th className="py-2">Learner</th><th>Score %</th><th>Grade</th><th>Remarks</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {marks.map((m, i) => (
                        <tr key={m.studentId}>
                          <td className="py-2 pr-2"><p className="font-bold text-slate-800">{m.name}</p><p className="text-[11px] font-bold text-slate-400">{m.admissionNumber}</p></td>
                          <td className="pr-2"><input type="number" aria-label={`${m.name} score`} min={0} max={100} step="any" disabled={locked} value={m.score ?? ""} onChange={(e) => setMark(i, { score: e.target.value })} className="w-20 px-2 py-1 border border-slate-200 rounded-lg disabled:bg-slate-50" /></td>
                          <td className="pr-2 text-xs font-black text-slate-600">{m.grade || "—"}</td>
                          <td><input aria-label={`${m.name} remarks`} maxLength={500} disabled={locked} value={m.remarks} onChange={(e) => setMark(i, { remarks: e.target.value })} className="w-full px-2 py-1 border border-slate-200 rounded-lg disabled:bg-slate-50" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <p className="text-[11px] font-bold text-slate-400">Leave a score blank to remove that learner&apos;s mark.</p>
              <div className="flex gap-3">
                <button onClick={() => setMarking(null)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button onClick={saveMarks} disabled={busy || locked || !marks?.length} className="px-5 py-2 text-sm font-black text-white bg-emerald-600 rounded-xl disabled:opacity-50">{busy ? "Saving..." : "Save Marks"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
