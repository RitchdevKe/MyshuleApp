"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, FileText, CheckCircle2, X, Pencil, Trash2, Eye, Send, Undo2, ClipboardList } from "lucide-react";
import { saveLessonPlan, reviewLessonPlan, deleteLessonPlan } from "@/app/actions/teaching";

type Plan = {
  id: string; subjectId: string; classId: string; staffId: string;
  subject: string; className: string; teacher: string; week: string; topic: string;
  objectives: string; activities: string; resources: string; status: string; reviewNotes: string; updatedAt: string;
};
type Data = {
  plans: Plan[];
  subjects: { id: string; name: string; code: string }[];
  classes: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  myStaffId: string | null;
};

const STATUS: Record<string, { label: string; style: string }> = {
  DRAFT: { label: "Draft", style: "bg-slate-100 text-slate-700 border-slate-200" },
  PENDING_REVIEW: { label: "Pending Review", style: "bg-amber-100 text-amber-700 border-amber-200" },
  APPROVED: { label: "Approved", style: "bg-emerald-100 text-emerald-700 border-emerald-200" },
};
const PAGE_SIZE = 15;

export default function LessonPlanningClient({ data }: { data: Data }) {
  const router = useRouter();
  // Local copy so status changes show at once; the server refresh replaces it when it lands.
  const [plans, setPlans] = useState(data.plans);
  useEffect(() => setPlans(data.plans), [data.plans]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [viewing, setViewing] = useState<Plan | null>(null);
  const [returnNotes, setReturnNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const blank = { subjectId: "", classId: "", staffId: data.myStaffId || "", week: "", topic: "", objectives: "", activities: "", resources: "" };
  const [form, setForm] = useState(blank);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => plans.filter((p) =>
      (statusFilter === "ALL" || p.status === statusFilter) &&
      (subjectFilter === "ALL" || p.subjectId === subjectFilter) &&
      (!q || [p.topic, p.subject, p.className, p.teacher, p.week].some((v) => v.toLowerCase().includes(q)))
    ),
    [plans, statusFilter, subjectFilter, q]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const count = (s: string) => plans.filter((p) => p.status === s).length;

  const ok = (msg: string) => { setError(null); setNotice(msg); router.refresh(); };
  const fail = (msg: string) => { setNotice(null); setError(msg); };

  const openNew = () => { setEditing(null); setForm(blank); setFormError(null); setFormOpen(true); };
  const openEdit = (p: Plan) => {
    setEditing(p);
    setForm({ subjectId: p.subjectId, classId: p.classId, staffId: p.staffId, week: p.week, topic: p.topic, objectives: p.objectives, activities: p.activities, resources: p.resources });
    setFormError(null);
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveLessonPlan(editing?.id || null, form);
      if (!res.success) return setFormError(res.error || "Could not save the lesson plan.");
      setFormOpen(false);
      ok(editing ? (editing.status === "APPROVED" ? `${form.topic.trim()} updated and sent back for review.` : `${form.topic.trim()} updated.`) : `${form.topic.trim()} saved as a draft.`);
    } catch {
      setFormError("Could not save the lesson plan. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const review = async (p: Plan, action: "SUBMIT" | "APPROVE" | "RETURN", notes?: string) => {
    // Inside the view modal the page banner is hidden behind the overlay, so show errors in the modal.
    const report = (msg: string) => (viewing ? setFormError(msg) : fail(msg));
    setBusy(true);
    setFormError(null);
    try {
      const res = await reviewLessonPlan(p.id, action, notes);
      if (!res.success) return report(res.error || "Could not update the plan.");
      const status = action === "APPROVE" ? "APPROVED" : action === "SUBMIT" ? "PENDING_REVIEW" : "DRAFT";
      setPlans((ps) => ps.map((x) => (x.id === p.id ? { ...x, status, reviewNotes: notes?.trim() ? notes.trim() : x.reviewNotes } : x)));
      setViewing(null);
      setReturnNotes("");
      ok(action === "SUBMIT" ? `${p.topic} submitted for review.` : action === "APPROVE" ? `${p.topic} approved.` : `${p.topic} returned to the teacher.`);
    } catch {
      report("Could not update the plan. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: Plan) => {
    if (!confirm(`Delete the lesson plan "${p.topic}"?`)) return;
    setBusy(true);
    try {
      const res = await deleteLessonPlan(p.id);
      if (!res.success) return fail(res.error || "Could not delete the plan.");
      setPlans((ps) => ps.filter((x) => x.id !== p.id));
      ok(`${p.topic} deleted.`);
    } catch {
      fail("Could not delete the plan. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500";

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button></div>}
      {notice && !error && <div role="status" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button></div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Plans", value: plans.length, icon: FileText },
          { label: "Drafts", value: count("DRAFT"), icon: Pencil },
          { label: "Pending Review", value: count("PENDING_REVIEW"), icon: ClipboardList },
          { label: "Approved", value: count("APPROVED"), icon: CheckCircle2 },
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
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search topic, class, teacher..." aria-label="Search lesson plans" className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl w-64" />
            </div>
            <select aria-label="Status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All statuses</option>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select aria-label="Subject" value={subjectFilter} onChange={(e) => { setSubjectFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All subjects</option>
              {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md"><Plus className="w-4 h-4" /> New Lesson Plan</button>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
              <tr>
                {["Topic", "Subject & Class", "Teacher", "Week", "Status", ""].map((h) => <th key={h} className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-primary-50/40">
                  <td className="px-5 py-3"><p className="font-bold text-slate-800">{p.topic}</p>{p.reviewNotes && p.status === "DRAFT" && <p className="text-[11px] font-bold text-amber-700 mt-0.5">Returned: {p.reviewNotes}</p>}</td>
                  <td className="px-5 py-3 font-semibold">{p.subject} · {p.className}</td>
                  <td className="px-5 py-3 font-semibold">{p.teacher}</td>
                  <td className="px-5 py-3 font-semibold">{p.week}</td>
                  <td className="px-5 py-3"><span className={`inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold border ${STATUS[p.status]?.style}`}>{STATUS[p.status]?.label || p.status}</span></td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => { setViewing(p); setReturnNotes(""); setFormError(null); }} aria-label={`View ${p.topic}`} className="p-1.5 text-slate-500 hover:text-primary-700 hover:bg-primary-50 rounded-lg"><Eye className="w-4 h-4" /></button>
                      {p.status === "DRAFT" && <button onClick={() => review(p, "SUBMIT")} disabled={busy} aria-label={`Submit ${p.topic} for review`} className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg"><Send className="w-4 h-4" /></button>}
                      <button onClick={() => openEdit(p)} aria-label={`Edit ${p.topic}`} className="p-1.5 text-slate-500 hover:text-primary-700 hover:bg-primary-50 rounded-lg"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => remove(p)} disabled={busy} aria-label={`Delete ${p.topic}`} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-16 text-center text-sm font-bold text-slate-500">{plans.length ? "No lesson plans match these filters." : "No lesson plans yet. Create the first one."}</p>}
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
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800">{editing ? "Edit Lesson Plan" : "New Lesson Plan"}</h2>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              {editing?.status === "APPROVED" && <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800">This plan is approved. Saving changes sends it back for review.</p>}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div><label htmlFor="lp-subject" className="block text-xs font-bold text-slate-700 mb-1">Subject</label>
                  <select id="lp-subject" required value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className={field}><option value="">Select...</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label htmlFor="lp-class" className="block text-xs font-bold text-slate-700 mb-1">Class</label>
                  <select id="lp-class" required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className={field}><option value="">Select...</option>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                <div><label htmlFor="lp-teacher" className="block text-xs font-bold text-slate-700 mb-1">Teacher</label>
                  <select id="lp-teacher" required value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} className={field}><option value="">Select...</option>{data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2"><label htmlFor="lp-topic" className="block text-xs font-bold text-slate-700 mb-1">Topic</label>
                  <input id="lp-topic" required maxLength={200} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} className={field} placeholder="e.g. Introduction to Fractions" /></div>
                <div><label htmlFor="lp-week" className="block text-xs font-bold text-slate-700 mb-1">Week</label>
                  <input id="lp-week" required maxLength={40} value={form.week} onChange={(e) => setForm({ ...form, week: e.target.value })} className={field} placeholder="e.g. Week 3" /></div>
              </div>
              <div><label htmlFor="lp-obj" className="block text-xs font-bold text-slate-700 mb-1">Learning Objectives</label>
                <textarea id="lp-obj" required rows={3} value={form.objectives} onChange={(e) => setForm({ ...form, objectives: e.target.value })} className={field} /></div>
              <div><label htmlFor="lp-act" className="block text-xs font-bold text-slate-700 mb-1">Activities</label>
                <textarea id="lp-act" required rows={3} value={form.activities} onChange={(e) => setForm({ ...form, activities: e.target.value })} className={field} /></div>
              <div><label htmlFor="lp-res" className="block text-xs font-bold text-slate-700 mb-1">Resources <span className="font-medium text-slate-400">(optional)</span></label>
                <textarea id="lp-res" rows={2} value={form.resources} onChange={(e) => setForm({ ...form, resources: e.target.value })} className={field} /></div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{busy ? "Saving..." : "Save Plan"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-800">{viewing.topic}</h2>
                <p className="text-xs font-bold text-slate-500">{viewing.subject} · {viewing.className} · {viewing.week} · {viewing.teacher}</p>
              </div>
              <button onClick={() => setViewing(null)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto text-sm">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <span className={`inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold border ${STATUS[viewing.status]?.style}`}>{STATUS[viewing.status]?.label}</span>
              {[["Objectives", viewing.objectives], ["Activities", viewing.activities], ["Resources", viewing.resources || "None listed"], ...(viewing.reviewNotes ? [["Reviewer notes", viewing.reviewNotes]] : [])].map(([k, v]) => (
                <div key={k}><p className="text-[11px] font-black uppercase tracking-wider text-slate-400">{k}</p><p className="font-medium text-slate-700 whitespace-pre-wrap mt-1">{v}</p></div>
              ))}
              {viewing.status !== "DRAFT" && (
                <div>
                  <label htmlFor="lp-notes" className="text-[11px] font-black uppercase tracking-wider text-slate-400">Notes for the teacher</label>
                  <textarea id="lp-notes" rows={2} value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} className={`${field} mt-1`} placeholder="Required when returning the plan" />
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap justify-end gap-2">
              {viewing.status === "DRAFT" && <button onClick={() => review(viewing, "SUBMIT")} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 text-sm font-black text-white bg-amber-600 rounded-xl disabled:opacity-50"><Send className="w-4 h-4" /> Submit for Review</button>}
              {viewing.status !== "DRAFT" && <button onClick={() => review(viewing, "RETURN", returnNotes)} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-slate-700 bg-white border border-slate-200 rounded-xl disabled:opacity-50"><Undo2 className="w-4 h-4" /> Return to Teacher</button>}
              {viewing.status === "PENDING_REVIEW" && <button onClick={() => review(viewing, "APPROVE", returnNotes)} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 text-sm font-black text-white bg-emerald-600 rounded-xl disabled:opacity-50"><CheckCircle2 className="w-4 h-4" /> Approve</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
