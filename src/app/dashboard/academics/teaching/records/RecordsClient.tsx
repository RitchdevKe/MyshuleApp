"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, ClipboardList, Archive, ArchiveRestore, X, Pencil, Trash2, FolderOpen } from "lucide-react";
import { saveTeachingRecord, deleteTeachingRecord } from "@/app/actions/teaching";

type Rec = {
  id: string; title: string; category: string; notes: string; staffId: string; teacher: string;
  subjectAllocationId: string | null; allocation: string; recordDate: string; status: string;
};
type Data = {
  records: Rec[];
  teachers: { id: string; name: string }[];
  allocations: { id: string; staffId: string; label: string }[];
  categories: string[];
  myStaffId: string | null;
};

const PAGE_SIZE = 15;
const toDay = (d: string | Date) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

export default function RecordsClient({ data }: { data: Data }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [status, setStatus] = useState("ACTIVE");
  const [teacher, setTeacher] = useState("ALL");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Rec | null>(null);
  const [viewing, setViewing] = useState<Rec | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const blank = { title: "", category: data.categories[0] || "", notes: "", staffId: data.myStaffId || "", subjectAllocationId: "", recordDate: toDay(new Date()), status: "ACTIVE" };
  const [form, setForm] = useState(blank);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => data.records.filter((r) =>
      (category === "ALL" || r.category === category) &&
      (status === "ALL" || r.status === status) &&
      (teacher === "ALL" || r.staffId === teacher) &&
      (!q || [r.title, r.teacher, r.allocation, r.notes].some((v) => v.toLowerCase().includes(q)))
    ),
    [data.records, category, status, teacher, q]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const teacherAllocations = data.allocations.filter((a) => a.staffId === form.staffId);

  const ok = (msg: string) => { setError(null); setNotice(msg); router.refresh(); };
  const fail = (msg: string) => { setNotice(null); setError(msg); };

  const openNew = () => { setEditing(null); setForm(blank); setFormError(null); setFormOpen(true); };
  const openEdit = (r: Rec) => {
    setViewing(null);
    setEditing(r);
    setForm({ title: r.title, category: r.category, notes: r.notes, staffId: r.staffId, subjectAllocationId: r.subjectAllocationId || "", recordDate: toDay(r.recordDate), status: r.status });
    setFormError(null);
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveTeachingRecord(editing?.id || null, { ...form, subjectAllocationId: form.subjectAllocationId || null });
      if (!res.success) return setFormError(res.error || "Could not save the record.");
      setFormOpen(false);
      ok(`${form.title.trim()} ${editing ? "updated" : "saved"}.`);
    } catch {
      setFormError("Could not save the record. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async (r: Rec) => {
    setBusy(true);
    try {
      const next = r.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED";
      const res = await saveTeachingRecord(r.id, { title: r.title, category: r.category, notes: r.notes, staffId: r.staffId, subjectAllocationId: r.subjectAllocationId, recordDate: toDay(r.recordDate), status: next });
      if (!res.success) return fail(res.error || "Could not update the record.");
      ok(`${r.title} ${next === "ARCHIVED" ? "archived" : "restored"}.`);
    } catch {
      fail("Could not update the record. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r: Rec) => {
    if (!confirm(`Delete the record "${r.title}"? This cannot be undone. Archive it instead to keep it.`)) return;
    setBusy(true);
    try {
      const res = await deleteTeachingRecord(r.id);
      if (!res.success) return fail(res.error || "Could not delete the record.");
      setViewing(null);
      ok(`${r.title} deleted.`);
    } catch {
      fail("Could not delete the record. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500";
  const active = data.records.filter((r) => r.status === "ACTIVE");
  const thisMonth = toDay(new Date()).slice(0, 7);

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button></div>}
      {notice && !error && <div role="status" className="flex justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button></div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Active Records", value: active.length, icon: ClipboardList },
          { label: "Added This Month", value: data.records.filter((r) => toDay(r.recordDate).startsWith(thisMonth)).length, icon: Plus },
          { label: "Schemes of Work", value: active.filter((r) => r.category === "Scheme of Work").length, icon: FolderOpen },
          { label: "Archived", value: data.records.length - active.length, icon: Archive },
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
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search records..." aria-label="Search records" className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl w-56" />
            </div>
            <select aria-label="Category" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All categories</option>
              {data.categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Teacher filter" value={teacher} onChange={(e) => { setTeacher(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All teachers</option>
              {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
              <option value="ALL">All</option>
            </select>
          </div>
          <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md"><Plus className="w-4 h-4" /> New Record</button>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
              <tr>{["Record", "Category", "Teacher", "Class", "Date", ""].map((h) => <th key={h} className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-primary-50/40">
                  <td className="px-5 py-3">
                    <button onClick={() => setViewing(r)} className="font-bold text-slate-800 hover:text-primary-700 text-left">{r.title}</button>
                    {r.status === "ARCHIVED" && <span className="ml-2 inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border bg-slate-100 text-slate-600 border-slate-200">Archived</span>}
                  </td>
                  <td className="px-5 py-3 font-semibold">{r.category}</td>
                  <td className="px-5 py-3 font-semibold">{r.teacher}</td>
                  <td className="px-5 py-3 font-semibold">{r.allocation || <span className="text-slate-400">General</span>}</td>
                  <td className="px-5 py-3 font-semibold whitespace-nowrap">{new Date(r.recordDate).toLocaleDateString()}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(r)} aria-label={`Edit ${r.title}`} className="p-1.5 text-slate-500 hover:text-primary-700 hover:bg-primary-50 rounded-lg"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => toggleArchive(r)} disabled={busy} aria-label={`${r.status === "ARCHIVED" ? "Restore" : "Archive"} ${r.title}`} className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg">{r.status === "ARCHIVED" ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}</button>
                      <button onClick={() => remove(r)} disabled={busy} aria-label={`Delete ${r.title}`} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-16 text-center text-sm font-bold text-slate-500">{data.records.length ? "No records match these filters." : "No teaching records yet. Add the first one."}</p>}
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
              <div>
                <h2 className="text-lg font-black text-slate-800">{viewing.title}</h2>
                <p className="text-xs font-bold text-slate-500">{viewing.category} · {viewing.teacher} · {new Date(viewing.recordDate).toLocaleDateString()}{viewing.allocation ? ` · ${viewing.allocation}` : ""}</p>
              </div>
              <button onClick={() => setViewing(null)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 overflow-y-auto text-sm text-slate-700 whitespace-pre-wrap">{viewing.notes || <span className="text-slate-400">No notes.</span>}</div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button onClick={() => openEdit(viewing)} className="px-4 py-2 text-sm font-bold text-primary-700 hover:bg-primary-50 rounded-xl">Edit</button>
              <button onClick={() => setViewing(null)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Close</button>
            </div>
          </div>
        </div>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800">{editing ? "Edit Record" : "New Teaching Record"}</h2>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 space-y-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div><label htmlFor="rc-title" className="block text-xs font-bold text-slate-700 mb-1">Title</label>
                <input id="rc-title" required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={field} placeholder="e.g. Term 1 scheme of work" /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="rc-cat" className="block text-xs font-bold text-slate-700 mb-1">Category</label>
                  <select id="rc-cat" required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={field}>{data.categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                <div><label htmlFor="rc-date" className="block text-xs font-bold text-slate-700 mb-1">Date</label>
                  <input id="rc-date" type="date" required value={form.recordDate} onChange={(e) => setForm({ ...form, recordDate: e.target.value })} className={field} /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="rc-teacher" className="block text-xs font-bold text-slate-700 mb-1">Teacher</label>
                  <select id="rc-teacher" required value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value, subjectAllocationId: "" })} className={field}><option value="">Select...</option>{data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
                <div><label htmlFor="rc-alloc" className="block text-xs font-bold text-slate-700 mb-1">Class <span className="font-medium text-slate-400">(optional)</span></label>
                  <select id="rc-alloc" value={form.subjectAllocationId} onChange={(e) => setForm({ ...form, subjectAllocationId: e.target.value })} className={field} disabled={!form.staffId}>
                    <option value="">General (no class)</option>
                    {teacherAllocations.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select></div>
              </div>
              <div><label htmlFor="rc-notes" className="block text-xs font-bold text-slate-700 mb-1">Notes</label>
                <textarea id="rc-notes" rows={6} maxLength={8000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={field} /></div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{busy ? "Saving..." : "Save Record"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
