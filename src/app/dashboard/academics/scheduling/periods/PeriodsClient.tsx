"use client";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, Plus, Clock, ArrowRight, Edit, Trash, X, Wand2 } from "lucide-react";
import { createPeriod, updatePeriod, deletePeriod, generatePeriodsFromSettings } from "@/app/actions/scheduling";

type Period = { id: string; name: string; startTime: string; endTime: string; type: string; _count?: { slots: number } };

const TYPES: { value: string; label: string; style: string }[] = [
  { value: "LESSON", label: "Lesson", style: "bg-blue-50 text-blue-700 border-blue-200" },
  { value: "BREAK", label: "Break", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { value: "LUNCH", label: "Lunch", style: "bg-teal-50 text-teal-700 border-teal-200" },
  { value: "ASSEMBLY", label: "Assembly", style: "bg-amber-50 text-amber-700 border-amber-200" },
  { value: "OTHER", label: "Other", style: "bg-slate-50 text-slate-700 border-slate-200" },
];
const typeInfo = (t: string) => TYPES.find((x) => x.value === t) || TYPES[4];

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const duration = (s: string, e: string) => Math.max(0, toMin(e) - toMin(s));
function formatTime(t: string) {
  const h = Number(t.slice(0, 2));
  return `${String(h % 12 || 12).padStart(2, "0")}:${t.slice(3, 5)} ${h >= 12 ? "PM" : "AM"}`;
}

export default function PeriodsClient({ periods }: { periods: Period[] }) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<Period | null>(null);
  const [formData, setFormData] = useState({ name: "", startTime: "08:00", endTime: "08:40", type: "LESSON" });
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const q = searchQuery.trim().toLowerCase();
  const rows = useMemo(() => periods.filter((p) => !q || p.name.toLowerCase().includes(q)), [periods, q]);

  const { teaching, breaks } = useMemo(() => {
    let teaching = 0, breaks = 0;
    for (const p of periods) {
      const d = duration(p.startTime, p.endTime);
      if (p.type === "LESSON") teaching += d;
      else if (p.type === "BREAK" || p.type === "LUNCH") breaks += d;
    }
    return { teaching, breaks };
  }, [periods]);

  const openAdd = () => {
    const last = periods[periods.length - 1];
    const start = last ? last.endTime : "08:00";
    const end = `${String(Math.min(23, Math.floor((toMin(start) + 40) / 60))).padStart(2, "0")}:${String((toMin(start) + 40) % 60).padStart(2, "0")}`;
    setEditing(null);
    setFormData({ name: "", startTime: start, endTime: end, type: "LESSON" });
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEdit = (p: Period) => {
    setEditing(p);
    setFormData({ name: p.name, startTime: p.startTime, endTime: p.endTime, type: p.type });
    setFormError(null);
    setIsModalOpen(true);
  };

  const done = (msg: string) => {
    setError(null);
    setNotice(msg);
    router.refresh();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const res = editing ? await updatePeriod(editing.id, formData) : await createPeriod(formData);
      if (!res.success) return setFormError(res.error || "Could not save the period.");
      setIsModalOpen(false);
      done(`${formData.name.trim()} ${editing ? "updated" : "added"}.`);
    } catch (err) {
      console.error(err);
      setFormError("Could not save the period. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Period) => {
    if (!confirm(`Delete the period "${p.name}"?`)) return;
    setBusyId(p.id);
    setNotice(null);
    try {
      const res = await deletePeriod(p.id);
      if (!res.success) return setError(res.error || "Could not delete the period.");
      done(`${p.name} deleted.`);
    } catch (err) {
      console.error(err);
      setError("Could not delete the period. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerate = async () => {
    setBusyId("generate");
    setNotice(null);
    try {
      const res = await generatePeriodsFromSettings();
      if (!res.success) return setError(res.error || "Could not generate periods.");
      done(`${res.count} periods created from the school day settings.`);
    } catch (err) {
      console.error(err);
      setError("Could not generate periods. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && !error && (
        <div role="status" className="flex items-start justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white/60 backdrop-blur-xl p-5 rounded-3xl border border-white/60 shadow-lg">
          <h3 className="text-sm font-bold text-slate-500">Total Periods</h3>
          <p className="text-3xl font-black text-slate-800 mt-1">{periods.length}</p>
          <p className="text-xs text-slate-400 mt-1 font-medium">{periods.filter((p) => p.type === "LESSON").length} teaching periods</p>
        </div>
        <div className="bg-white/60 backdrop-blur-xl p-5 rounded-3xl border border-white/60 shadow-lg">
          <h3 className="text-sm font-bold text-slate-500">Teaching Time</h3>
          <p className="text-3xl font-black text-blue-700 mt-1">{teaching} <span className="text-lg text-blue-500/70">mins</span></p>
          <p className="text-xs text-slate-400 mt-1 font-medium">Daily instructional time</p>
        </div>
        <div className="bg-white/60 backdrop-blur-xl p-5 rounded-3xl border border-white/60 shadow-lg">
          <h3 className="text-sm font-bold text-slate-500">Break Time</h3>
          <p className="text-3xl font-black text-emerald-700 mt-1">{breaks} <span className="text-lg text-emerald-500/70">mins</span></p>
          <p className="text-xs text-slate-400 mt-1 font-medium">Breaks and lunch</p>
        </div>
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/60 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[400px]">
        <div className="p-5 border-b border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search periods..."
              aria-label="Search periods"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-sm font-bold bg-white/80 border border-slate-200/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <div className="flex items-center gap-3">
            {periods.length === 0 && (
              <button
                type="button"
                onClick={handleGenerate}
                disabled={busyId === "generate"}
                className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-primary-900 bg-primary-50 border border-primary-100 rounded-xl hover:bg-primary-100 disabled:opacity-50"
              >
                <Wand2 className="w-4 h-4" /> {busyId === "generate" ? "Generating..." : "Generate from school day settings"}
              </button>
            )}
            <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 transition-colors shadow-sm">
              <Plus className="w-4 h-4" /> Add Period
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50/50 text-[10px] uppercase font-black text-slate-500 border-b border-slate-200/60 tracking-wider">
              <tr>
                <th className="px-6 py-4">Period Name</th>
                <th className="px-6 py-4">Time Slot</th>
                <th className="px-6 py-4">Duration</th>
                <th className="px-6 py-4">Type</th>
                <th className="px-6 py-4">Lessons</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500 font-medium">
                    {periods.length === 0 ? (
                      <>No periods yet. Add them one by one, or generate them from <Link href="/dashboard/settings/academic/timetable" className="text-primary-700 underline">the school day settings</Link>.</>
                    ) : "No periods match your search."}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="hover:bg-white/80 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary-50 text-primary-900 rounded-lg"><Clock className="w-4 h-4" /></div>
                        <span className="font-bold text-slate-800">{row.name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 font-bold text-slate-700">
                        <span>{formatTime(row.startTime)}</span>
                        <ArrowRight className="w-3 h-3 text-slate-400" />
                        <span>{formatTime(row.endTime)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 font-bold text-slate-600">{duration(row.startTime, row.endTime)} mins</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold border ${typeInfo(row.type).style}`}>{typeInfo(row.type).label}</span>
                    </td>
                    <td className="px-6 py-4 font-bold text-slate-500">{row.type === "LESSON" ? row._count?.slots ?? 0 : "–"}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => openEdit(row)} aria-label={`Edit ${row.name}`} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDelete(row)} disabled={busyId === row.id} aria-label={`Delete ${row.name}`} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50">
                          <Trash className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800">{editing ? "Edit Period" : "Add Period"}</h2>
              <button onClick={() => setIsModalOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div>
                <label htmlFor="period-name" className="block text-sm font-bold text-slate-700 mb-1.5">Period Name</label>
                <input id="period-name" type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-900" placeholder="e.g. Period 1" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="period-start" className="block text-sm font-bold text-slate-700 mb-1.5">Start Time</label>
                  <input id="period-start" type="time" required value={formData.startTime} onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-900" />
                </div>
                <div>
                  <label htmlFor="period-end" className="block text-sm font-bold text-slate-700 mb-1.5">End Time</label>
                  <input id="period-end" type="time" required value={formData.endTime} onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-900" />
                </div>
              </div>
              <div>
                <label htmlFor="period-type" className="block text-sm font-bold text-slate-700 mb-1.5">Period Type</label>
                <select id="period-type" value={formData.type} onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-900">
                  {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div className="pt-4 flex items-center justify-end gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-sm transition-colors disabled:opacity-50">
                  {saving ? "Saving..." : "Save Period"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
