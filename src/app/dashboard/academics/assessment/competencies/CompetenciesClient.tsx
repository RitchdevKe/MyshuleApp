"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, Target, Pencil, Trash2, X } from "lucide-react";
import { saveCompetency, deleteCompetency } from "@/app/actions/assessment";

type Competency = { id: string; code: string; name: string; description: string; gradeLevel: string; subjectId: string | null; subject: string; status: string };
type Data = { competencies: Competency[]; subjects: { id: string; name: string; code: string }[]; gradeLevels: string[] };

const PAGE_SIZE = 15;

export default function CompetenciesClient({ data }: { data: Data }) {
  const router = useRouter();
  const [items, setItems] = useState(data.competencies);
  useEffect(() => setItems(data.competencies), [data.competencies]);
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Competency | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const blank = { code: "", name: "", description: "", gradeLevel: data.gradeLevels[0] || "All Grades", subjectId: "", status: "ACTIVE" };
  const [form, setForm] = useState(blank);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => items.filter((c) =>
      (level === "ALL" || c.gradeLevel === level) &&
      (status === "ALL" || c.status === status) &&
      (!q || [c.code, c.name, c.subject, c.description].some((v) => v.toLowerCase().includes(q)))
    ),
    [items, level, status, q]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  // Levels in use that are no longer class names (e.g. a renamed class) still need to be choosable.
  const levelOptions = Array.from(new Set([...data.gradeLevels, ...items.map((c) => c.gradeLevel)]));

  const ok = (msg: string) => { setError(null); setNotice(msg); router.refresh(); };
  const fail = (msg: string) => { setNotice(null); setError(msg); };

  const openNew = () => { setEditing(null); setForm(blank); setFormError(null); setFormOpen(true); };
  const openEdit = (c: Competency) => {
    setEditing(c);
    setForm({ code: c.code, name: c.name, description: c.description, gradeLevel: c.gradeLevel, subjectId: c.subjectId || "", status: c.status });
    setFormError(null);
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveCompetency(editing?.id || null, { ...form, subjectId: form.subjectId || null });
      if (!res.success) return setFormError(res.error || "Could not save the competency.");
      setFormOpen(false);
      ok(`${form.name.trim()} ${editing ? "updated" : "added"}.`);
    } catch {
      setFormError("Could not save the competency. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: Competency) => {
    if (!confirm(`Delete the competency "${c.code} ${c.name}"?`)) return;
    setBusy(true);
    try {
      const res = await deleteCompetency(c.id);
      if (!res.success) return fail(res.error || "Could not delete the competency.");
      setItems((xs) => xs.filter((x) => x.id !== c.id));
      ok(`${c.name} deleted.`);
    } catch {
      fail("Could not delete the competency. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500";
  const active = items.filter((c) => c.status === "ACTIVE").length;

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button></div>}
      {notice && !error && <div role="status" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button></div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Competencies", value: items.length, tone: "text-slate-800" },
          { label: "Active", value: active, tone: "text-emerald-600" },
          { label: "Draft", value: items.length - active, tone: "text-amber-600" },
          { label: "Subjects Mapped", value: new Set(items.map((c) => c.subjectId).filter(Boolean)).size, tone: "text-indigo-600" },
        ].map((c) => (
          <div key={c.label} className="bg-white/60 backdrop-blur-xl border border-white/60 rounded-2xl p-4 shadow-sm flex flex-col">
            <span className="text-sm font-bold text-slate-500">{c.label}</span>
            <span className={`text-3xl font-black mt-1 ${c.tone}`}>{c.value}</span>
          </div>
        ))}
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/60 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[400px]">
        <div className="p-5 border-b border-slate-200/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search competencies..." aria-label="Search competencies" className="pl-9 pr-4 py-2 text-sm font-semibold bg-white/80 border border-slate-200 rounded-xl w-60" />
            </div>
            <select aria-label="Grade level filter" value={level} onChange={(e) => { setLevel(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All grade levels</option>
              {levelOptions.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="DRAFT">Draft</option>
            </select>
          </div>
          <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 shadow-sm"><Plus className="w-4 h-4" /> Add Competency</button>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50/50 text-[10px] uppercase font-black text-slate-500 border-b border-slate-200/60 tracking-wider">
              <tr><th className="px-6 py-4">Code & Competency</th><th className="px-6 py-4">Level</th><th className="px-6 py-4">Description</th><th className="px-6 py-4">Subject</th><th className="px-6 py-4">Status</th><th className="px-6 py-4 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-white/80">
                  <td className="px-6 py-4"><div className="flex items-center gap-3"><div className="p-2 bg-primary-50 text-primary-900 rounded-lg"><Target className="w-4 h-4" /></div><div><p className="font-bold text-slate-800">{c.name}</p><p className="text-xs font-bold text-slate-400">{c.code}</p></div></div></td>
                  <td className="px-6 py-4 font-bold text-slate-700">{c.gradeLevel}</td>
                  <td className="px-6 py-4 font-medium text-slate-500 max-w-xs truncate" title={c.description}>{c.description || "—"}</td>
                  <td className="px-6 py-4">{c.subject ? <span className="bg-white px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold">{c.subject}</span> : <span className="text-slate-400 text-xs italic">Cross-cutting</span>}</td>
                  <td className="px-6 py-4"><span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold border ${c.status === "ACTIVE" ? "bg-emerald-100/80 text-emerald-700 border-emerald-200" : "bg-amber-100/80 text-amber-700 border-amber-200"}`}>{c.status === "ACTIVE" ? "Active" : "Draft"}</span></td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(c)} aria-label={`Edit ${c.code}`} className="p-1.5 text-slate-500 hover:text-primary-900 hover:bg-primary-50 rounded-lg"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => remove(c)} disabled={busy} aria-label={`Delete ${c.code}`} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-14 text-center text-sm font-bold text-slate-500">{items.length ? "No competencies match these filters." : "No competencies yet. Add the first one."}</p>}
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
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-800">{editing ? "Edit Competency" : "Add Competency"}</h3>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-50 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 flex flex-col gap-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="cp-code" className="block text-xs font-bold text-slate-500 uppercase mb-1">Code</label><input id="cp-code" required maxLength={30} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className={field} placeholder="e.g. COMP-01" /></div>
                <div><label htmlFor="cp-level" className="block text-xs font-bold text-slate-500 uppercase mb-1">Grade Level</label><select id="cp-level" value={form.gradeLevel} onChange={(e) => setForm({ ...form, gradeLevel: e.target.value })} className={field}>{levelOptions.map((l) => <option key={l} value={l}>{l}</option>)}</select></div>
              </div>
              <div><label htmlFor="cp-name" className="block text-xs font-bold text-slate-500 uppercase mb-1">Competency Name</label><input id="cp-name" required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} placeholder="e.g. Critical Thinking and Problem Solving" /></div>
              <div><label htmlFor="cp-desc" className="block text-xs font-bold text-slate-500 uppercase mb-1">Description <span className="normal-case font-medium text-slate-400">(optional)</span></label><textarea id="cp-desc" rows={3} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={field} /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="cp-subject" className="block text-xs font-bold text-slate-500 uppercase mb-1">Subject</label><select id="cp-subject" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className={field}><option value="">Cross-cutting (no subject)</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label htmlFor="cp-status" className="block text-xs font-bold text-slate-500 uppercase mb-1">Status</label><select id="cp-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={field}><option value="ACTIVE">Active</option><option value="DRAFT">Draft</option></select></div>
              </div>
              <div className="pt-2 flex justify-end gap-3">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{busy ? "Saving..." : editing ? "Save Changes" : "Add Competency"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
