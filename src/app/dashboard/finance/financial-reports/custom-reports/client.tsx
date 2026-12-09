"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { FileBox, Plus, Search, FileText, Trash2, X } from "lucide-react";
import { createCustomReportAction, deleteCustomReportAction } from "./actions";

type Report = { id: string; name: string; description: string | null; config: { source?: string; range?: string }; createdAt: string; addedBy: string | null };

const SOURCES: Record<string, { label: string; path: string }> = {
  TRIAL_BALANCE: { label: "Trial balance", path: "standard" },
  INCOME_STATEMENT: { label: "Income statement", path: "income-statement" },
  BALANCE_SHEET: { label: "Balance sheet", path: "balance-sheet" },
  CASH_FLOW: { label: "Cash flow", path: "cash-flow-statement" },
  MANAGEMENT: { label: "Monthly management report", path: "management" },
  FEES_BY_CLASS: { label: "Fees by term and class", path: "school-reports" },
};
const RANGES: Record<string, string> = { CURRENT_YEAR: "Current financial year", THIS_MONTH: "This month", LAST_MONTH: "Last month", YEAR_TO_DATE: "Calendar year to date" };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function rangeQuery(range?: string) {
  const now = new Date();
  if (range === "THIS_MONTH") return `?from=${ymd(new Date(now.getFullYear(), now.getMonth(), 1))}&to=${ymd(now)}`;
  if (range === "LAST_MONTH") return `?from=${ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1))}&to=${ymd(new Date(now.getFullYear(), now.getMonth(), 0))}`;
  if (range === "YEAR_TO_DATE") return `?from=${now.getFullYear()}-01-01&to=${ymd(now)}`;
  return "";
}

export default function CustomReportsClient({ initialReports }: { initialReports: Report[] }) {
  const router = useRouter();
  const [reports, setReports] = useState(initialReports);
  React.useEffect(() => setReports(initialReports), [initialReports]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ name: "", description: "", source: "INCOME_STATEMENT", range: "CURRENT_YEAR" });
  const [err, setErr] = useState<{ field?: string; error: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!form.name.trim()) return setErr({ field: "name", error: "Report name is required." });
    setSaving(true);
    const res = await createCustomReportAction(form);
    setSaving(false);
    if (!res.success) return setErr({ field: res.field, error: res.error });
    setReports((r) => [{ id: res.id!, name: form.name.trim(), description: form.description.trim() || null, config: { source: form.source, range: form.range }, createdAt: new Date().toISOString(), addedBy: "You" }, ...r]);
    setNotice({ ok: true, text: `Report "${form.name.trim()}" saved.` });
    setForm({ ...form, name: "", description: "" });
  };
  const remove = async (r: Report) => {
    if (!window.confirm(`Delete "${r.name}"?`)) return;
    const res = await deleteCustomReportAction(r.id);
    if (res.success) {
      setReports((rs) => rs.filter((x) => x.id !== r.id));
      setNotice({ ok: true, text: `Report "${r.name}" deleted.` });
    } else setNotice({ ok: false, text: res.error });
  };
  const shown = reports.filter((r) => `${r.name} ${r.description ?? ""}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800">Saved Reports</h2>
          <p className="text-sm font-medium text-slate-500 mt-1">Save a report with its date range and open it in one click.</p>
        </div>
        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search saved reports..." className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm" />
        </div>
      </div>
      {notice && (
        <div className={`px-4 py-3 rounded-xl text-sm font-semibold flex justify-between ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
          <span>{notice.text}</span><button onClick={() => setNotice(null)}><X className="w-4 h-4" /></button>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <form onSubmit={save} noValidate className="lg:col-span-1 bg-slate-50 border border-slate-200 rounded-3xl p-5 space-y-3 self-start">
          <h3 className="font-bold text-slate-800">New saved report</h3>
          {err && !err.field && <p className="text-sm text-rose-600">{err.error}</p>}
          <div><label className="text-xs font-bold text-slate-500 uppercase">Name</label><input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`w-full px-3 py-2 bg-white border rounded-lg text-sm ${err?.field === "name" ? "border-rose-400" : "border-slate-200"}`} />{err?.field === "name" && <p className="text-xs text-rose-600 mt-1">{err.error}</p>}</div>
          <div><label className="text-xs font-bold text-slate-500 uppercase">Report</label><select name="source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm">{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          <div><label className="text-xs font-bold text-slate-500 uppercase">Date range</label><select name="range" value={form.range} onChange={(e) => setForm({ ...form, range: e.target.value })} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm">{Object.entries(RANGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="text-xs font-bold text-slate-500 uppercase">Description</label><input name="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm" /></div>
          <button disabled={saving} className="w-full py-2.5 bg-primary-900 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"><Plus className="w-4 h-4" />{saving ? "Saving..." : "Save Report"}</button>
        </form>
        <div className="lg:col-span-3">
          {shown.length === 0 ? (
            <div className="text-center py-12 bg-slate-50 rounded-2xl border border-dashed border-slate-300">
              <FileBox className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="font-bold text-slate-700">No saved reports</p>
              <p className="text-sm text-slate-500 mt-1">Use the form to save one.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {shown.map((r) => {
                const src = SOURCES[r.config.source ?? ""];
                return (
                  <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
                    <div className="flex justify-between items-start mb-2">
                      <FileText className="w-5 h-5 text-primary-600" />
                      <button onClick={() => remove(r)} title="Delete" className="text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                    </div>
                    <h4 className="font-bold text-slate-800 text-lg">{r.name}</h4>
                    <p className="text-sm text-slate-500 flex-1">{r.description || "No description."}</p>
                    <p className="text-xs text-slate-500 mt-3">{src?.label ?? "Legacy report"} · {RANGES[r.config.range ?? ""] ?? "-"}</p>
                    <p className="text-xs text-slate-400">Added {new Date(r.createdAt).toLocaleDateString("en-KE")}{r.addedBy ? ` by ${r.addedBy}` : ""}</p>
                    {src && <button onClick={() => router.push(`/dashboard/finance/financial-reports/${src.path}${rangeQuery(r.config.range)}`)} className="mt-3 py-2 border border-primary-200 text-primary-900 rounded-xl text-sm font-bold hover:bg-primary-50">Open report</button>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
