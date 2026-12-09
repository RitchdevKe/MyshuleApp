"use client";

import React, { useEffect, useState } from "react";
import { Calendar, Lock, Unlock, Settings, AlertTriangle, Plus, PlayCircle, Trash2, X } from "lucide-react";
import { addFinancialYear, updateFinancialYear, setFinancialYearClosed, deleteFinancialYear } from "./actions";

type FinancialYear = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
  entries: number;
  budgets: number;
  addedBy: string | null;
};

const EMPTY = { name: "", startDate: "", endDate: "" };
const toInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });

export default function FinancialYearClient({ financialYears }: { financialYears: FinancialYear[] }) {
  const [years, setYears] = useState(financialYears);
  useEffect(() => setYears(financialYears), [financialYears]);
  const [modal, setModal] = useState<null | { id?: string }>(null);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState<{ field?: string; error: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const now = Date.now();
  const current = years.find((y) => new Date(y.startDate).getTime() <= now && new Date(y.endDate).getTime() >= now) ?? years.find((y) => !y.isClosed) ?? years[0];

  const sorted = (list: FinancialYear[]) => [...list].sort((a, b) => b.startDate.localeCompare(a.startDate));

  const openAdd = () => {
    setForm(EMPTY);
    setFormError(null);
    setModal({});
  };
  const openEdit = (y: FinancialYear) => {
    setForm({ name: y.name, startDate: toInput(y.startDate), endDate: toInput(y.endDate) });
    setFormError(null);
    setModal({ id: y.id });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.name.trim()) return setFormError({ field: "name", error: "Year name is required." });
    if (!form.startDate) return setFormError({ field: "startDate", error: "Start date is required." });
    if (!form.endDate) return setFormError({ field: "endDate", error: "End date is required." });
    if (form.endDate <= form.startDate) return setFormError({ field: "endDate", error: "End date must be after the start date." });
    setSaving(true);
    try {
      const res = modal?.id ? await updateFinancialYear(modal.id, form) : await addFinancialYear(form);
      if (!res.success) return setFormError({ field: res.field, error: res.error });
      const [sy, sm, sd] = form.startDate.split("-").map(Number);
      const [ey, em, ed] = form.endDate.split("-").map(Number);
      const startDate = new Date(sy, sm - 1, sd).toISOString();
      const endDate = new Date(ey, em - 1, ed, 23, 59, 59).toISOString();
      if (modal?.id) {
        const id = modal.id;
        setYears((ys) => sorted(ys.map((y) => (y.id === id ? { ...y, name: form.name.trim(), startDate, endDate } : y))));
        setNotice({ ok: true, text: `${form.name.trim()} updated.` });
      } else {
        setYears((ys) => sorted([...ys, { id: res.id!, name: form.name.trim(), startDate, endDate, isClosed: false, entries: 0, budgets: 0, addedBy: "You" }]));
        setNotice({ ok: true, text: `${form.name.trim()} created.` });
      }
      setModal(null);
    } catch {
      setFormError({ error: "Something went wrong. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (y: FinancialYear) => {
    if (!y.isClosed && !window.confirm(`Close ${y.name}? Nothing can be posted on dates inside a closed year.`)) return;
    setBusyId(y.id);
    const res = await setFinancialYearClosed(y.id, !y.isClosed);
    setBusyId(null);
    if (res.success) {
      setYears((ys) => ys.map((x) => (x.id === y.id ? { ...x, isClosed: !y.isClosed } : x)));
      setNotice({ ok: true, text: `${y.name} ${y.isClosed ? "re-opened" : "closed"}.` });
    } else setNotice({ ok: false, text: res.error });
  };

  const remove = async (y: FinancialYear) => {
    if (!window.confirm(`Delete ${y.name}?`)) return;
    setBusyId(y.id);
    const res = await deleteFinancialYear(y.id);
    setBusyId(null);
    if (res.success) {
      setYears((ys) => ys.filter((x) => x.id !== y.id));
      setNotice({ ok: true, text: `${y.name} deleted.` });
    } else setNotice({ ok: false, text: res.error });
  };

  const inputCls = (f: string) => `w-full border rounded-lg px-3 py-2 ${formError?.field === f ? "border-rose-400" : "border-slate-200"}`;

  return (
    <div className="space-y-6">
      {notice && (
        <div className={`px-4 py-3 rounded-xl text-sm font-semibold flex justify-between ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      {current ? (
        <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <div className="w-16 h-16 bg-primary-50 rounded-2xl flex items-center justify-center shrink-0 border border-primary-100">
              <Calendar className="w-8 h-8 text-primary-900" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase text-slate-400">Current year</p>
              <h2 className="text-2xl font-black text-slate-800 tracking-tight">{current.name} {current.isClosed && <span className="text-sm text-rose-600">(Closed)</span>}</h2>
              <p className="text-sm font-bold text-slate-500 mt-1">{fmtDate(current.startDate)} - {fmtDate(current.endDate)} · {current.entries} journal entries</p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
            <button onClick={() => openEdit(current)} className="flex items-center justify-center gap-2 px-5 py-3 bg-white border border-slate-200 text-slate-700 rounded-xl font-bold text-sm hover:bg-slate-50 shadow-sm">
              <Settings className="w-4 h-4 text-slate-400" /> Year Settings
            </button>
            <button onClick={() => toggle(current)} disabled={busyId === current.id} className={`flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm shadow-sm disabled:opacity-50 ${current.isClosed ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700 hover:bg-rose-100"}`}>
              {current.isClosed ? <><PlayCircle className="w-4 h-4" /> Re-open Year</> : <><Lock className="w-4 h-4" /> Close Financial Year</>}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <p className="text-slate-500 font-bold">No financial years yet. Add one, or one is created automatically for the calendar year when the first document posts.</p>
        </div>
      )}

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
        <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-black text-slate-800 text-lg">Financial Years</h3>
            <p className="text-sm text-slate-500 font-medium">Closing a year blocks any posting dated inside it.</p>
          </div>
          <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2 bg-primary-900 text-white rounded-lg font-bold text-sm hover:bg-primary-800">
            <Plus className="w-4 h-4" /> Add Year
          </button>
        </div>
        <div className="p-6">
          {years.length === 0 ? (
            <p className="text-center text-slate-500 py-6">No financial years.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {years.map((y) => (
                <div key={y.id} className={`p-5 rounded-2xl border ${y.isClosed ? "bg-slate-50 border-slate-200" : "bg-primary-50 border-primary-200"}`}>
                  <div className="flex justify-between items-start mb-2">
                    <h4 className={`font-bold ${y.isClosed ? "text-slate-700" : "text-primary-900"}`}>{y.name}</h4>
                    {y.isClosed ? <Lock className="w-4 h-4 text-slate-400" /> : <Unlock className="w-4 h-4 text-primary-600" />}
                  </div>
                  <p className="text-xs text-slate-500">{fmtDate(y.startDate)} - {fmtDate(y.endDate)}</p>
                  <p className="text-xs text-slate-500">{y.entries} entries{y.budgets ? ` · ${y.budgets} budgets` : ""}</p>
                  {y.addedBy && <p className="text-xs text-slate-400">Added by {y.addedBy}</p>}
                  <div className="flex items-center justify-between mt-4">
                    <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-black uppercase ${y.isClosed ? "bg-slate-200 text-slate-600" : "bg-primary-900 text-white"}`}>{y.isClosed ? "Closed" : "Open"}</span>
                    <div className="flex items-center gap-2">
                      <button onClick={() => openEdit(y)} className="text-xs font-bold text-slate-600 hover:text-slate-900">Edit</button>
                      <button onClick={() => toggle(y)} disabled={busyId === y.id} className={`text-xs font-bold flex items-center gap-1 disabled:opacity-50 ${y.isClosed ? "text-emerald-600" : "text-primary-700"}`}>
                        {y.isClosed ? <>Re-open <PlayCircle className="w-3 h-3" /></> : <>Close <Lock className="w-3 h-3" /></>}
                      </button>
                      {y.entries === 0 && y.budgets === 0 && (
                        <button onClick={() => remove(y)} disabled={busyId === y.id} title="Delete" className="text-slate-400 hover:text-rose-600 disabled:opacity-50"><Trash2 className="w-3.5 h-3.5" /></button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="p-4 bg-amber-50 border-t border-amber-100 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm font-medium text-amber-800">Re-opening a closed year allows postings into it again and may change reports already issued for that year. Every close and re-open is recorded in the audit log.</p>
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-xl">
            <h3 className="text-xl font-bold mb-4">{modal.id ? "Edit Financial Year" : "Add Financial Year"}</h3>
            <form onSubmit={submit} className="space-y-4" noValidate>
              {formError && !formError.field && <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-sm">{formError.error}</div>}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Year Name</label>
                <input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls("name")} placeholder="e.g. FY 2027" />
                {formError?.field === "name" && <p className="text-xs text-rose-600 mt-1">{formError.error}</p>}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Start Date</label>
                <input name="startDate" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputCls("startDate")} />
                {formError?.field === "startDate" && <p className="text-xs text-rose-600 mt-1">{formError.error}</p>}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">End Date</label>
                <input name="endDate" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className={inputCls("endDate")} />
                {formError?.field === "endDate" && <p className="text-xs text-rose-600 mt-1">{formError.error}</p>}
              </div>
              <div className="flex justify-end gap-3 mt-6">
                <button type="button" onClick={() => setModal(null)} className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-lg disabled:opacity-50">
                  {saving ? "Saving..." : modal.id ? "Update" : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
