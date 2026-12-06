"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, LayoutList, CheckCircle2, Pencil, Trash2, X, Eye } from "lucide-react";
import { saveRubric, deleteRubric } from "@/app/actions/assessment";

type Level = { label: string; score: number | string };
type Rubric = { id: string; name: string; type: string; strand: string; subjectId: string | null; subject: string; criteria: string[]; levels: { label: string; score: number }[]; status: string };
type Data = { rubrics: Rubric[]; subjects: { id: string; name: string; code: string }[] };

const PAGE_SIZE = 15;
const CBC_LEVELS: Level[] = [
  { label: "Exceeding Expectation", score: 4 },
  { label: "Meeting Expectation", score: 3 },
  { label: "Approaching Expectation", score: 2 },
  { label: "Below Expectation", score: 1 },
];

export default function RubricsClient({ data }: { data: Data }) {
  const router = useRouter();
  const [items, setItems] = useState(data.rubrics);
  useEffect(() => setItems(data.rubrics), [data.rubrics]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Rubric | null>(null);
  const [viewing, setViewing] = useState<Rubric | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const blank = { name: "", type: "Standard", strand: "", subjectId: "", status: "ACTIVE", criteria: [""], levels: CBC_LEVELS };
  const [form, setForm] = useState<{ name: string; type: string; strand: string; subjectId: string; status: string; criteria: string[]; levels: Level[] }>(blank);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => items.filter((r) => (status === "ALL" || r.status === status) && (!q || [r.name, r.strand, r.subject].some((v) => v.toLowerCase().includes(q)))),
    [items, status, q]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const ok = (msg: string) => { setError(null); setNotice(msg); router.refresh(); };
  const fail = (msg: string) => { setNotice(null); setError(msg); };

  const openNew = () => { setEditing(null); setForm(blank); setFormError(null); setFormOpen(true); };
  const openEdit = (r: Rubric) => {
    setViewing(null);
    setEditing(r);
    setForm({ name: r.name, type: r.type, strand: r.strand, subjectId: r.subjectId || "", status: r.status, criteria: r.criteria.length ? r.criteria : [""], levels: r.levels.length ? r.levels : CBC_LEVELS });
    setFormError(null);
    setFormOpen(true);
  };

  const setCriterion = (i: number, v: string) => setForm((f) => ({ ...f, criteria: f.criteria.map((c, j) => (j === i ? v : c)) }));
  const setLevel = (i: number, patch: Partial<Level>) => setForm((f) => ({ ...f, levels: f.levels.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveRubric(editing?.id || null, {
        ...form,
        subjectId: form.subjectId || null,
        criteria: form.criteria,
        levels: form.levels.map((l) => ({ label: l.label, score: Number(l.score) })),
      });
      if (!res.success) return setFormError(res.error || "Could not save the rubric.");
      setFormOpen(false);
      ok(`${form.name.trim()} ${editing ? "updated" : "created"}.`);
    } catch {
      setFormError("Could not save the rubric. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r: Rubric) => {
    if (!confirm(`Delete the rubric "${r.name}"?`)) return;
    setBusy(true);
    try {
      const res = await deleteRubric(r.id);
      if (!res.success) return fail(res.error || "Could not delete the rubric.");
      setItems((xs) => xs.filter((x) => x.id !== r.id));
      ok(`${r.name} deleted.`);
    } catch {
      fail("Could not delete the rubric. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500";
  const active = items.filter((r) => r.status === "ACTIVE").length;

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button></div>}
      {notice && !error && <div role="status" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button></div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Rubrics", value: items.length },
          { label: "Active Rubrics", value: active },
          { label: "Draft Rubrics", value: items.length - active },
          { label: "Standard Rubrics", value: items.filter((r) => r.type === "Standard").length },
        ].map((c) => (
          <div key={c.label} className="bg-white/60 backdrop-blur-xl border border-white/60 rounded-3xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-600">{c.label}</h3>
            <p className="text-3xl font-black text-slate-800 mt-1">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/60 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[400px]">
        <div className="p-5 border-b border-slate-200/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search rubrics..." aria-label="Search rubrics" className="pl-9 pr-4 py-2 text-sm font-semibold bg-white/80 border border-slate-200 rounded-xl w-60" />
            </div>
            <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="DRAFT">Draft</option>
            </select>
          </div>
          <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 shadow-sm"><Plus className="w-4 h-4" /> Create Rubric</button>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50/50 text-[10px] uppercase font-black text-slate-500 border-b border-slate-200/60 tracking-wider">
              <tr><th className="px-6 py-4">Rubric</th><th className="px-6 py-4">Type</th><th className="px-6 py-4">Structure</th><th className="px-6 py-4">Strand / Subject</th><th className="px-6 py-4">Status</th><th className="px-6 py-4 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-white/80">
                  <td className="px-6 py-4"><div className="flex items-center gap-3"><div className="p-2 bg-primary-50 text-primary-900 rounded-lg"><LayoutList className="w-4 h-4" /></div><span className="font-bold text-slate-800">{r.name}</span></div></td>
                  <td className="px-6 py-4"><span className="bg-white px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold">{r.type}</span></td>
                  <td className="px-6 py-4"><p className="font-bold text-slate-700">{r.criteria.length} criteria</p><p className="text-[10px] font-bold uppercase text-slate-400">{r.levels.length} levels</p></td>
                  <td className="px-6 py-4 font-bold text-slate-600">{[r.strand, r.subject].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="px-6 py-4"><span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold border ${r.status === "ACTIVE" ? "bg-emerald-100/80 text-emerald-700 border-emerald-200" : "bg-slate-100/80 text-slate-700 border-slate-200"}`}>{r.status === "ACTIVE" && <CheckCircle2 className="w-3 h-3" />}{r.status === "ACTIVE" ? "Active" : "Draft"}</span></td>
                  <td className="px-6 py-4">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setViewing(r)} aria-label={`View ${r.name}`} className="p-1.5 text-slate-500 hover:text-primary-900 hover:bg-primary-50 rounded-lg"><Eye className="w-4 h-4" /></button>
                      <button onClick={() => openEdit(r)} aria-label={`Edit ${r.name}`} className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => remove(r)} disabled={busy} aria-label={`Delete ${r.name}`} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-14 text-center text-sm font-bold text-slate-500">{items.length ? "No rubrics match these filters." : "No rubrics yet. Create the first one."}</p>}
        </div>
        <div className="p-4 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold text-slate-500 bg-white/40">
          <span>Showing {rows.length} of {filtered.length} · Page {currentPage} of {pageCount}</span>
          <div className="flex gap-1">
            <button onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg disabled:opacity-40">Prev</button>
            <button onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div><h2 className="text-lg font-black text-slate-800">{viewing.name}</h2><p className="text-xs font-bold text-slate-500">{[viewing.type, viewing.strand, viewing.subject].filter(Boolean).join(" · ")}</p></div>
              <button onClick={() => setViewing(null)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 overflow-auto">
              <table className="w-full text-sm border border-slate-200">
                <thead className="bg-slate-50"><tr><th className="p-2 text-left text-xs font-black text-slate-500 border border-slate-200">Criterion</th>{viewing.levels.map((l) => <th key={l.label} className="p-2 text-xs font-black text-slate-500 border border-slate-200">{l.label}<span className="block font-bold text-slate-400">{l.score}</span></th>)}</tr></thead>
                <tbody>{viewing.criteria.map((c) => <tr key={c}><td className="p-2 font-bold text-slate-700 border border-slate-200">{c}</td>{viewing.levels.map((l) => <td key={l.label} className="p-2 border border-slate-200" />)}</tr>)}</tbody>
              </table>
              <p className="mt-3 text-xs font-bold text-slate-400">Print this page to use the rubric as a marking sheet.</p>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => window.print()} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Print</button>
              <button onClick={() => openEdit(viewing)} className="px-4 py-2 text-sm font-bold text-primary-700 hover:bg-primary-50 rounded-xl">Edit</button>
            </div>
          </div>
        </div>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800">{editing ? "Edit Rubric" : "Create Rubric"}</h2>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-5 flex flex-col gap-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div><label htmlFor="rb-name" className="block text-xs font-bold text-slate-500 uppercase mb-1">Rubric Name</label><input id="rb-name" required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} placeholder="e.g. Grade 4 Reading Fluency" /></div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div><label htmlFor="rb-type" className="block text-xs font-bold text-slate-500 uppercase mb-1">Type</label><select id="rb-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={field}><option value="Standard">Standard</option><option value="Custom">Custom</option></select></div>
                <div><label htmlFor="rb-status" className="block text-xs font-bold text-slate-500 uppercase mb-1">Status</label><select id="rb-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={field}><option value="ACTIVE">Active</option><option value="DRAFT">Draft</option></select></div>
                <div><label htmlFor="rb-subject" className="block text-xs font-bold text-slate-500 uppercase mb-1">Subject</label><select id="rb-subject" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className={field}><option value="">Any</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label htmlFor="rb-strand" className="block text-xs font-bold text-slate-500 uppercase mb-1">Strand</label><input id="rb-strand" maxLength={200} value={form.strand} onChange={(e) => setForm({ ...form, strand: e.target.value })} className={field} placeholder="e.g. Reading" /></div>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-slate-500 uppercase mb-1">Criteria</legend>
                {form.criteria.map((c, i) => (
                  <div key={i} className="flex gap-2">
                    <input aria-label={`Criterion ${i + 1}`} maxLength={300} value={c} onChange={(e) => setCriterion(i, e.target.value)} className={field} placeholder={`Criterion ${i + 1}, e.g. Pronounces words correctly`} />
                    <button type="button" onClick={() => setForm((f) => ({ ...f, criteria: f.criteria.filter((_, j) => j !== i) }))} disabled={form.criteria.length <= 1} aria-label={`Remove criterion ${i + 1}`} className="px-2 text-slate-400 hover:text-red-600 disabled:opacity-30"><X className="w-4 h-4" /></button>
                  </div>
                ))}
                <button type="button" onClick={() => setForm((f) => ({ ...f, criteria: [...f.criteria, ""] }))} className="text-xs font-black text-primary-700">+ Add criterion</button>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-slate-500 uppercase mb-1">Performance Levels <span className="normal-case font-medium text-slate-400">(label and score)</span></legend>
                {form.levels.map((l, i) => (
                  <div key={i} className="flex gap-2">
                    <input aria-label={`Level ${i + 1} label`} maxLength={80} value={l.label} onChange={(e) => setLevel(i, { label: e.target.value })} className={field} />
                    <input aria-label={`Level ${i + 1} score`} type="number" min={0} max={100} step="any" value={l.score} onChange={(e) => setLevel(i, { score: e.target.value })} className={`${field} w-24`} />
                    <button type="button" onClick={() => setForm((f) => ({ ...f, levels: f.levels.filter((_, j) => j !== i) }))} disabled={form.levels.length <= 2} aria-label={`Remove level ${i + 1}`} className="px-2 text-slate-400 hover:text-red-600 disabled:opacity-30"><X className="w-4 h-4" /></button>
                  </div>
                ))}
                <div className="flex gap-4">
                  <button type="button" onClick={() => setForm((f) => ({ ...f, levels: [...f.levels, { label: "", score: "" }] }))} className="text-xs font-black text-primary-700">+ Add level</button>
                  <button type="button" onClick={() => setForm((f) => ({ ...f, levels: CBC_LEVELS }))} className="text-xs font-black text-slate-500">Use CBC 4-level scale</button>
                </div>
              </fieldset>

              <div className="pt-2 flex justify-end gap-3">
                <button type="button" onClick={() => setFormOpen(false)} className="px-5 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{busy ? "Saving..." : editing ? "Save Changes" : "Create Rubric"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
