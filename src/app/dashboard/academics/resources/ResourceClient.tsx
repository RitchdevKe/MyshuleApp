"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, ExternalLink, Pencil, Trash2, X, FileText, Eye, Clock, Layers } from "lucide-react";
import { saveResource, deleteResource, recordResourceView } from "@/app/actions/resources";

type Item = {
  id: string; title: string; description: string; url: string; format: string;
  subjectId: string | null; subject: string; classId: string | null; className: string;
  durationMinutes: number | null; year: number | null; paperType: string; status: string; views: number; addedBy: string; createdAt: string;
};
type Data = {
  kind: string;
  items: Item[];
  subjects: { id: string; name: string }[];
  classes: { id: string; name: string }[];
  formats: string[];
  paperTypes: string[];
};
type Copy = { noun: string; plural: string; addLabel: string; titlePlaceholder: string; urlPlaceholder: string; urlRequired: boolean };

const COPY: Record<string, Copy> = {
  MATERIAL: { noun: "material", plural: "Study Materials", addLabel: "Add Material", titlePlaceholder: "e.g. Fractions revision notes", urlPlaceholder: "https://drive.google.com/... (optional if you type the notes below)", urlRequired: false },
  VIDEO: { noun: "video", plural: "Video Lessons", addLabel: "Add Video", titlePlaceholder: "e.g. Adding fractions with unlike denominators", urlPlaceholder: "https://www.youtube.com/watch?v=...", urlRequired: true },
  PAST_PAPER: { noun: "past paper", plural: "Past Papers", addLabel: "Add Past Paper", titlePlaceholder: "e.g. Grade 6 Mathematics End Term 2", urlPlaceholder: "https://drive.google.com/... (PDF link)", urlRequired: true },
  ELEARNING: { noun: "module", plural: "E-Learning Modules", addLabel: "Add Module", titlePlaceholder: "e.g. Interactive fractions practice", urlPlaceholder: "https://...", urlRequired: true },
};
const PAGE_SIZE = 15;

export default function ResourceClient({ data }: { data: Data }) {
  const router = useRouter();
  const copy = COPY[data.kind];
  const isVideo = data.kind === "VIDEO";
  const isPaper = data.kind === "PAST_PAPER";
  const [items, setItems] = useState(data.items);
  useEffect(() => setItems(data.items), [data.items]);
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [classFilter, setClassFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [viewing, setViewing] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const blank = { title: "", description: "", url: "", format: "", subjectId: "", classId: "", durationMinutes: "" as string | number, year: String(new Date().getFullYear()) as string | number, paperType: "End Term", status: "PUBLISHED" };
  const [form, setForm] = useState(blank);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => items.filter((r) =>
      (subjectFilter === "ALL" || r.subjectId === subjectFilter) &&
      (classFilter === "ALL" || r.classId === classFilter) &&
      (statusFilter === "ALL" || r.status === statusFilter) &&
      (!q || [r.title, r.description, r.subject, r.className, r.paperType].some((v) => v.toLowerCase().includes(q)))
    ),
    [items, subjectFilter, classFilter, statusFilter, q]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const published = items.filter((i) => i.status === "PUBLISHED").length;
  const totalViews = items.reduce((n, i) => n + i.views, 0);
  const minutes = items.reduce((n, i) => n + (i.durationMinutes || 0), 0);

  const ok = (msg: string) => { setError(null); setNotice(msg); router.refresh(); };
  const fail = (msg: string) => { setNotice(null); setError(msg); };

  const openNew = () => { setEditing(null); setForm(blank); setFormError(null); setFormOpen(true); };
  const openEdit = (r: Item) => {
    setViewing(null);
    setEditing(r);
    setForm({ title: r.title, description: r.description, url: r.url, format: r.format || "", subjectId: r.subjectId || "", classId: r.classId || "", durationMinutes: r.durationMinutes ?? "", year: r.year ?? "", paperType: r.paperType || "End Term", status: r.status });
    setFormError(null);
    setFormOpen(true);
  };

  const open = (r: Item) => {
    // Notes-only materials are read in the view modal; that still counts as an open.
    if (r.url) window.open(r.url, "_blank", "noopener,noreferrer");
    else setViewing({ ...r, views: r.views + 1 });
    setItems((xs) => xs.map((x) => (x.id === r.id ? { ...x, views: x.views + 1 } : x)));
    recordResourceView(r.id).catch(() => {});
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveResource(editing?.id || null, data.kind, { ...form, subjectId: form.subjectId || null, classId: form.classId || null });
      if (!res.success) return setFormError(res.error || `Could not save the ${copy.noun}.`);
      setFormOpen(false);
      ok(`${form.title.trim()} ${editing ? "updated" : "added"}.`);
    } catch {
      setFormError(`Could not save the ${copy.noun}. Check your connection and try again.`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r: Item) => {
    if (!confirm(`Delete "${r.title}"?`)) return;
    setBusy(true);
    try {
      const res = await deleteResource(r.id);
      if (!res.success) return fail(res.error || `Could not delete the ${copy.noun}.`);
      setItems((xs) => xs.filter((x) => x.id !== r.id));
      setViewing(null);
      ok(`${r.title} deleted.`);
    } catch {
      fail(`Could not delete the ${copy.noun}. Check your connection and try again.`);
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500";
  const context = (r: Item) => [r.subject, r.className, isPaper && r.year ? `${r.paperType || "Paper"} ${r.year}` : "", isVideo && r.durationMinutes ? `${r.durationMinutes} min` : ""].filter(Boolean).join(" · ");

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button></div>}
      {notice && !error && <div role="status" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button></div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: copy.plural, value: items.length, icon: Layers },
          { label: "Published", value: published, icon: FileText },
          { label: "Times Opened", value: totalViews, icon: Eye },
          isVideo ? { label: "Hours of Video", value: (minutes / 60).toFixed(1), icon: Clock } : { label: "Subjects Covered", value: new Set(items.map((i) => i.subjectId).filter(Boolean)).size, icon: Layers },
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

      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[420px]">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={`Search ${copy.plural.toLowerCase()}...`} aria-label={`Search ${copy.plural}`} className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl w-56" />
            </div>
            <select aria-label="Subject filter" value={subjectFilter} onChange={(e) => { setSubjectFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl"><option value="ALL">All subjects</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <select aria-label="Class filter" value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl"><option value="ALL">All classes</option>{data.classes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <select aria-label="Status filter" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl"><option value="ALL">All statuses</option><option value="PUBLISHED">Published</option><option value="DRAFT">Draft</option></select>
          </div>
          <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md"><Plus className="w-4 h-4" /> {copy.addLabel}</button>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
              <tr>{["Title", "Subject · Class", "Format", "Opened", "Status", ""].map((h) => <th key={h} className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-primary-50/40">
                  <td className="px-5 py-3"><button onClick={() => setViewing(r)} className="font-bold text-slate-800 hover:text-primary-700 text-left">{r.title}</button><p className="text-[11px] font-bold text-slate-400">Added {r.createdAt}{r.addedBy ? ` by ${r.addedBy}` : ""}</p></td>
                  <td className="px-5 py-3 font-semibold">{context(r) || <span className="text-slate-400">General</span>}</td>
                  <td className="px-5 py-3 font-semibold">{r.format || "—"}</td>
                  <td className="px-5 py-3 font-semibold">{r.views}</td>
                  <td className="px-5 py-3"><span className={`inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold border ${r.status === "PUBLISHED" ? "bg-emerald-100 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200"}`}>{r.status === "PUBLISHED" ? "Published" : "Draft"}</span></td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => open(r)} aria-label={`Open ${r.title}`} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg">{r.url ? <ExternalLink className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
                      <button onClick={() => openEdit(r)} aria-label={`Edit ${r.title}`} className="p-1.5 text-slate-500 hover:text-primary-700 hover:bg-primary-50 rounded-lg"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => remove(r)} disabled={busy} aria-label={`Delete ${r.title}`} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-16 text-center text-sm font-bold text-slate-500">{items.length ? `No ${copy.plural.toLowerCase()} match these filters.` : `No ${copy.plural.toLowerCase()} yet. Add the first one.`}</p>}
        </div>
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60">
          <span className="font-bold">Showing {rows.length} of {filtered.length} · Page {currentPage} of {pageCount}</span>
          <div className="flex gap-1">
            <button onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">Prev</button>
            <button onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div><h2 className="text-lg font-black text-slate-800">{viewing.title}</h2><p className="text-xs font-bold text-slate-500">{context(viewing) || "General"}{viewing.format ? ` · ${viewing.format}` : ""}</p></div>
              <button onClick={() => setViewing(null)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 overflow-y-auto text-sm text-slate-700 whitespace-pre-wrap">{viewing.description || <span className="text-slate-400">No description.</span>}</div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
              {viewing.url && <button onClick={() => open(viewing)} className="flex items-center gap-1.5 px-4 py-2 text-sm font-black text-white bg-emerald-600 rounded-xl"><ExternalLink className="w-4 h-4" /> Open link</button>}
              <button onClick={() => openEdit(viewing)} className="px-4 py-2 text-sm font-bold text-primary-700 hover:bg-primary-50 rounded-xl">Edit</button>
            </div>
          </div>
        </div>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800">{editing ? `Edit ${copy.noun}` : copy.addLabel}</h2>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div><label htmlFor="rs-title" className="block text-xs font-bold text-slate-700 mb-1">Title</label><input id="rs-title" required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={field} placeholder={copy.titlePlaceholder} /></div>
              <div><label htmlFor="rs-url" className="block text-xs font-bold text-slate-700 mb-1">Link{copy.urlRequired ? "" : " (optional)"}</label><input id="rs-url" type="url" required={copy.urlRequired} maxLength={1000} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className={field} placeholder={copy.urlPlaceholder} /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="rs-subject" className="block text-xs font-bold text-slate-700 mb-1">Subject{isPaper ? "" : " (optional)"}</label><select id="rs-subject" required={isPaper} value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className={field}><option value="">{isPaper ? "Select..." : "General"}</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label htmlFor="rs-class" className="block text-xs font-bold text-slate-700 mb-1">Class (optional)</label><select id="rs-class" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className={field}><option value="">All classes</option>{data.classes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="rs-format" className="block text-xs font-bold text-slate-700 mb-1">Format</label><select id="rs-format" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })} className={field}><option value="">Not specified</option>{data.formats.map((f) => <option key={f} value={f}>{f}</option>)}</select></div>
                {isVideo && <div><label htmlFor="rs-dur" className="block text-xs font-bold text-slate-700 mb-1">Duration (minutes)</label><input id="rs-dur" type="number" min={1} max={600} step={1} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} className={field} /></div>}
                {isPaper && <div><label htmlFor="rs-year" className="block text-xs font-bold text-slate-700 mb-1">Year</label><input id="rs-year" type="number" required min={1990} max={new Date().getFullYear()} value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} className={field} /></div>}
                {!isVideo && !isPaper && <div><label htmlFor="rs-status" className="block text-xs font-bold text-slate-700 mb-1">Status</label><select id="rs-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={field}><option value="PUBLISHED">Published</option><option value="DRAFT">Draft</option></select></div>}
              </div>
              {(isVideo || isPaper) && (
                <div className="grid grid-cols-2 gap-4">
                  {isPaper && <div><label htmlFor="rs-ptype" className="block text-xs font-bold text-slate-700 mb-1">Paper type</label><select id="rs-ptype" value={form.paperType} onChange={(e) => setForm({ ...form, paperType: e.target.value })} className={field}>{data.paperTypes.map((p) => <option key={p} value={p}>{p}</option>)}</select></div>}
                  <div><label htmlFor="rs-status" className="block text-xs font-bold text-slate-700 mb-1">Status</label><select id="rs-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={field}><option value="PUBLISHED">Published</option><option value="DRAFT">Draft</option></select></div>
                </div>
              )}
              <div><label htmlFor="rs-desc" className="block text-xs font-bold text-slate-700 mb-1">{data.kind === "MATERIAL" ? "Notes / description" : "Description (optional)"}</label><textarea id="rs-desc" rows={data.kind === "MATERIAL" ? 6 : 3} maxLength={4000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={field} /></div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{busy ? "Saving..." : editing ? "Save Changes" : copy.addLabel}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
