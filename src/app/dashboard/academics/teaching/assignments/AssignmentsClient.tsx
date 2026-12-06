"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, FileText, CheckSquare, Clock, X, Pencil, Trash2, ClipboardCheck } from "lucide-react";
import { saveAssignment, deleteAssignment, getAssignmentGradebook, saveAssignmentGrades } from "@/app/actions/teaching";

type Assignment = {
  id: string; title: string; description: string; subjectId: string; streamId: string; staffId: string;
  subject: string; streamName: string; teacher: string; dueDate: string; maxScore: number | null; status: string;
  submitted: number; graded: number; classSize: number;
};
type Data = {
  assignments: Assignment[];
  subjects: { id: string; name: string }[];
  streams: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  myStaffId: string | null;
};
type GradeRow = { studentId: string; admissionNumber: string; name: string; submitted: boolean; score: number | string | null; feedback: string };

const STATUS: Record<string, { label: string; style: string }> = {
  DRAFT: { label: "Draft", style: "bg-slate-100 text-slate-700 border-slate-200" },
  PUBLISHED: { label: "Published", style: "bg-blue-100 text-blue-700 border-blue-200" },
  CLOSED: { label: "Closed", style: "bg-emerald-100 text-emerald-700 border-emerald-200" },
};
const PAGE_SIZE = 15;
const toDay = (d: string | Date) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

export default function AssignmentsClient({ data }: { data: Data }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [marking, setMarking] = useState<Assignment | null>(null);
  const [grades, setGrades] = useState<GradeRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const blank = { title: "", description: "", subjectId: "", streamId: "", staffId: data.myStaffId || "", dueDate: "", maxScore: "" as string | number, status: "DRAFT" };
  const [form, setForm] = useState(blank);

  const today = toDay(new Date());
  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => data.assignments.filter((a) =>
      (statusFilter === "ALL" || a.status === statusFilter) &&
      (!q || [a.title, a.subject, a.streamName, a.teacher].some((v) => v.toLowerCase().includes(q)))
    ),
    [data.assignments, statusFilter, q]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const ok = (msg: string) => { setError(null); setNotice(msg); router.refresh(); };
  const fail = (msg: string) => { setNotice(null); setError(msg); };

  const openNew = () => { setEditing(null); setForm(blank); setFormError(null); setFormOpen(true); };
  const openEdit = (a: Assignment) => {
    setEditing(a);
    setForm({ title: a.title, description: a.description, subjectId: a.subjectId, streamId: a.streamId, staffId: a.staffId, dueDate: toDay(a.dueDate), maxScore: a.maxScore ?? "", status: a.status });
    setFormError(null);
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveAssignment(editing?.id || null, form);
      if (!res.success) return setFormError(res.error || "Could not save the assignment.");
      setFormOpen(false);
      ok(`${form.title.trim()} ${editing ? "updated" : "created"}.`);
    } catch {
      setFormError("Could not save the assignment. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a: Assignment) => {
    if (!confirm(`Delete the assignment "${a.title}"?`)) return;
    setBusy(true);
    try {
      const res = await deleteAssignment(a.id);
      if (!res.success) return fail(res.error || "Could not delete the assignment.");
      ok(`${a.title} deleted.`);
    } catch {
      fail("Could not delete the assignment. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const openMarking = async (a: Assignment) => {
    setMarking(a);
    setGrades(null);
    setFormError(null);
    try {
      const res = await getAssignmentGradebook(a.id);
      if (!res.success) { setMarking(null); return fail(res.error); }
      setGrades(res.rows.map((r) => ({ ...r, score: r.score ?? "" })));
    } catch {
      setMarking(null);
      fail("Could not load the class list. Check your connection and try again.");
    }
  };

  const setRow = (i: number, patch: Partial<GradeRow>) => setGrades((g) => (g ? g.map((r, j) => (j === i ? { ...r, ...patch } : r)) : g));

  const saveGrades = async () => {
    if (!marking || !grades) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveAssignmentGrades(marking.id, grades.map((g) => ({ studentId: g.studentId, submitted: g.submitted, score: g.score, feedback: g.feedback })));
      if (!res.success) return setFormError(res.error || "Could not save the marks.");
      setMarking(null);
      ok(`Marks saved for ${marking.title}: ${res.count} submission(s).`);
    } catch {
      setFormError("Could not save the marks. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500";
  const open = data.assignments.filter((a) => a.status === "PUBLISHED");

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button></div>}
      {notice && !error && <div role="status" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button></div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Assignments", value: data.assignments.length, icon: FileText },
          { label: "Published", value: open.length, icon: Clock },
          { label: "Overdue (still open)", value: open.filter((a) => toDay(a.dueDate) < today).length, icon: Clock },
          { label: "Awaiting Marks", value: open.reduce((n, a) => n + (a.submitted - a.graded), 0), icon: CheckSquare },
        ].map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl p-4 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-700 flex items-center justify-center"><Icon className="w-5 h-5" /></div>
              <div><p className="text-2xl font-black text-slate-800 leading-tight">{c.value}</p><p className="text-xs font-bold text-slate-500">{c.label}</p></div>
            </div>
          );
        })}
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[460px]">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search assignments..." aria-label="Search assignments" className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl w-64" />
            </div>
            <select aria-label="Status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All statuses</option>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md"><Plus className="w-4 h-4" /> New Assignment</button>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
              <tr>{["Assignment", "Class", "Teacher", "Due", "Submitted", "Status", ""].map((h) => <th key={h} className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((a) => {
                const overdue = a.status === "PUBLISHED" && toDay(a.dueDate) < today;
                return (
                  <tr key={a.id} className="hover:bg-primary-50/40">
                    <td className="px-5 py-3"><p className="font-bold text-slate-800">{a.title}</p><p className="text-[11px] font-bold text-slate-500">{a.subject}{a.maxScore ? ` · out of ${a.maxScore}` : ""}</p></td>
                    <td className="px-5 py-3 font-semibold">{a.streamName}</td>
                    <td className="px-5 py-3 font-semibold">{a.teacher}</td>
                    <td className={`px-5 py-3 font-semibold whitespace-nowrap ${overdue ? "text-rose-600" : ""}`}>{new Date(a.dueDate).toLocaleDateString()}{overdue ? " (overdue)" : ""}</td>
                    <td className="px-5 py-3 font-semibold">{a.submitted} / {a.classSize}<span className="block text-[11px] text-slate-400">{a.graded} marked</span></td>
                    <td className="px-5 py-3"><span className={`inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold border ${STATUS[a.status]?.style}`}>{STATUS[a.status]?.label}</span></td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openMarking(a)} aria-label={`Mark ${a.title}`} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg"><ClipboardCheck className="w-4 h-4" /></button>
                        <button onClick={() => openEdit(a)} aria-label={`Edit ${a.title}`} className="p-1.5 text-slate-500 hover:text-primary-700 hover:bg-primary-50 rounded-lg"><Pencil className="w-4 h-4" /></button>
                        <button onClick={() => remove(a)} disabled={busy} aria-label={`Delete ${a.title}`} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-16 text-center text-sm font-bold text-slate-500">{data.assignments.length ? "No assignments match these filters." : "No assignments yet. Create the first one."}</p>}
        </div>
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60">
          <span className="font-bold">Showing {rows.length} of {filtered.length} · Page {currentPage} of {pageCount}</span>
          <div className="flex gap-1">
            <button onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">Prev</button>
            <button onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800">{editing ? "Edit Assignment" : "New Assignment"}</h2>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div><label htmlFor="as-title" className="block text-xs font-bold text-slate-700 mb-1">Title</label>
                <input id="as-title" required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={field} placeholder="e.g. Fractions worksheet" /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="as-subject" className="block text-xs font-bold text-slate-700 mb-1">Subject</label>
                  <select id="as-subject" required value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className={field}><option value="">Select...</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label htmlFor="as-stream" className="block text-xs font-bold text-slate-700 mb-1">Class Stream</label>
                  <select id="as-stream" required value={form.streamId} onChange={(e) => setForm({ ...form, streamId: e.target.value })} className={field}><option value="">Select...</option>{data.streams.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div><label htmlFor="as-teacher" className="block text-xs font-bold text-slate-700 mb-1">Teacher</label>
                  <select id="as-teacher" required value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} className={field}><option value="">Select...</option>{data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
                <div><label htmlFor="as-due" className="block text-xs font-bold text-slate-700 mb-1">Due Date</label>
                  <input id="as-due" type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={field} /></div>
                <div><label htmlFor="as-max" className="block text-xs font-bold text-slate-700 mb-1">Out of <span className="font-medium text-slate-400">(optional)</span></label>
                  <input id="as-max" type="number" min={1} max={1000} step="any" value={form.maxScore} onChange={(e) => setForm({ ...form, maxScore: e.target.value })} className={field} /></div>
              </div>
              <div><label htmlFor="as-desc" className="block text-xs font-bold text-slate-700 mb-1">Instructions <span className="font-medium text-slate-400">(optional)</span></label>
                <textarea id="as-desc" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={field} /></div>
              <div><label htmlFor="as-status" className="block text-xs font-bold text-slate-700 mb-1">Status</label>
                <select id="as-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={field}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{busy ? "Saving..." : "Save Assignment"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {marking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-800">Mark: {marking.title}</h2>
                <p className="text-xs font-bold text-slate-500">{marking.streamName} · {marking.subject}{marking.maxScore ? ` · out of ${marking.maxScore}` : ""}</p>
              </div>
              <button onClick={() => setMarking(null)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 overflow-y-auto">
              {formError && <div role="alert" className="mb-3 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              {!grades ? <p className="text-sm font-bold text-slate-500">Loading class list...</p> : grades.length === 0 ? <p className="text-sm font-bold text-slate-500">No students are enrolled in this stream this year.</p> : (
                <table className="w-full text-sm">
                  <thead><tr className="text-[11px] font-black uppercase tracking-wider text-slate-400 text-left"><th className="py-2">Student</th><th>Submitted</th><th>Score</th><th>Feedback</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {grades.map((g, i) => (
                      <tr key={g.studentId}>
                        <td className="py-2 pr-2"><p className="font-bold text-slate-800">{g.name}</p><p className="text-[11px] font-bold text-slate-400">{g.admissionNumber}</p></td>
                        <td><input type="checkbox" aria-label={`${g.name} submitted`} checked={g.submitted} onChange={(e) => setRow(i, { submitted: e.target.checked, ...(e.target.checked ? {} : { score: "" }) })} className="w-4 h-4" /></td>
                        <td className="pr-2"><input type="number" aria-label={`${g.name} score`} min={0} max={marking.maxScore ?? undefined} step="any" disabled={!g.submitted} value={g.score ?? ""} onChange={(e) => setRow(i, { score: e.target.value })} className="w-20 px-2 py-1 border border-slate-200 rounded-lg disabled:bg-slate-50" /></td>
                        <td><input aria-label={`${g.name} feedback`} maxLength={1000} disabled={!g.submitted} value={g.feedback} onChange={(e) => setRow(i, { feedback: e.target.value })} className="w-full px-2 py-1 border border-slate-200 rounded-lg disabled:bg-slate-50" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button onClick={() => setMarking(null)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
              <button onClick={saveGrades} disabled={busy || !grades?.length} className="px-5 py-2 text-sm font-black text-white bg-emerald-600 rounded-xl disabled:opacity-50">{busy ? "Saving..." : "Save Marks"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
