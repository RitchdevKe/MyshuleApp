"use client";

import React, { useMemo, useState } from "react";
import { Search, AlertCircle, CheckCircle2, Clock, Edit2, X, RefreshCw, Infinity as InfinityIcon } from "lucide-react";
import { updateContractTerms, renewContract } from "@/app/actions/hr/employees";

type Row = {
  id: string; firstName: string; lastName: string; jobTitle: string; department: string;
  employeeNumber: string; hireDate: string; endDate: string | null; status: string;
};
type ContractStatus = "Permanent" | "Active" | "Expiring Soon" | "Expired" | "Ended";

const DAY = 86400000;
function contractStatus(r: Row): ContractStatus {
  if (r.status === "TERMINATED" || r.status === "RESIGNED") return "Ended";
  if (!r.endDate) return "Permanent";
  const end = new Date(r.endDate).getTime();
  if (end < Date.now()) return "Expired";
  if (end <= Date.now() + 30 * DAY) return "Expiring Soon";
  return "Active";
}
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "N/A");
const toInput = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");

const badge: Record<ContractStatus, string> = {
  Permanent: "bg-blue-50 text-blue-600",
  Active: "bg-emerald-50 text-emerald-600",
  "Expiring Soon": "bg-amber-50 text-amber-600",
  Expired: "bg-red-50 text-red-600",
  Ended: "bg-slate-100 text-slate-500",
};

export default function ContractsClient({ initialStaff }: { initialStaff: Row[] }) {
  const [rows, setRows] = useState<Row[]>(initialStaff);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ContractStatus>("ALL");
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState({ startDate: "", endDate: "" });
  const [renewing, setRenewing] = useState<Row | null>(null);
  const [months, setMonths] = useState(12);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const withStatus = useMemo(() => rows.map((r) => ({ ...r, cStatus: contractStatus(r) })), [rows]);
  const filtered = withStatus.filter((c) => {
    const q = searchQuery.toLowerCase();
    const match = `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) || c.employeeNumber.toLowerCase().includes(q) || c.jobTitle.toLowerCase().includes(q);
    return match && (statusFilter === "ALL" || c.cStatus === statusFilter);
  });
  const count = (s: ContractStatus) => withStatus.filter((c) => c.cStatus === s).length;

  const patch = (id: string, data: Partial<Row>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...data } : r)));

  const openEdit = (r: Row) => {
    setEditing(r);
    setForm({ startDate: toInput(r.hireDate), endDate: toInput(r.endDate) });
    setError("");
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError("");
    try {
      const res = await updateContractTerms(editing.id, form);
      if (res.success) {
        patch(editing.id, { hireDate: res.data.hireDate, endDate: res.data.endDate });
        setNotice({ type: "ok", text: res.message });
        setEditing(null);
      } else setError(res.error);
    } catch {
      setError("Could not reach the server. Please try again.");
    }
    setSaving(false);
  };

  const doRenew = async () => {
    if (!renewing) return;
    setSaving(true);
    setError("");
    try {
      const res = await renewContract(renewing.id, months);
      if (res.success) {
        patch(renewing.id, { endDate: res.data.endDate });
        setNotice({ type: "ok", text: `${renewing.firstName} ${renewing.lastName}: ${res.message}` });
        setRenewing(null);
      } else setError(res.error);
    } catch {
      setError("Could not reach the server. Please try again.");
    }
    setSaving(false);
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div className={`flex items-start gap-2 p-4 rounded-2xl text-sm font-bold ${notice.type === "ok" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
          <span className="flex-1" data-testid="contracts-notice">{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {[
          { label: "Permanent", value: count("Permanent"), icon: InfinityIcon, cls: "bg-blue-50 text-blue-600" },
          { label: "Fixed-term active", value: count("Active"), icon: CheckCircle2, cls: "bg-emerald-50 text-emerald-600" },
          { label: "Expiring in 30 days", value: count("Expiring Soon"), icon: Clock, cls: "bg-amber-50 text-amber-600" },
          { label: "Expired", value: count("Expired"), icon: AlertCircle, cls: "bg-red-50 text-red-600" },
        ].map((c) => (
          <div key={c.label} className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
            <div className={`p-3 rounded-2xl ${c.cls}`}><c.icon className="w-6 h-6" /></div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{c.label}</p>
              <p className="text-2xl font-black text-slate-800">{c.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by name, staff number or role..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm">
            <option value="ALL">All contracts</option>
            <option value="Permanent">Permanent</option>
            <option value="Active">Fixed-term active</option>
            <option value="Expiring Soon">Expiring soon</option>
            <option value="Expired">Expired</option>
            <option value="Ended">Ended (left school)</option>
          </select>
        </div>
        <p className="px-6 pt-3 text-xs text-slate-500">
          Contract terms come from each staff record&apos;s hire date and end date (no end date = permanent). Add staff in the Directory.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Staff No.</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Employee</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Type</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Duration</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.id} data-staff-id={c.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-4 px-6 font-bold text-slate-700 text-sm">{c.employeeNumber}</td>
                  <td className="py-4 px-6">
                    <p className="font-bold text-slate-800 text-sm">{c.firstName} {c.lastName}</p>
                    <p className="text-xs text-slate-500 font-medium">{c.jobTitle} · {c.department}</p>
                  </td>
                  <td className="py-4 px-6"><span className="px-3 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded-lg">{c.endDate ? "Fixed-term" : "Permanent"}</span></td>
                  <td className="py-4 px-6">
                    <p className="text-sm text-slate-600 font-medium">{fmt(c.hireDate)}</p>
                    <p className="text-xs text-slate-400">to {c.endDate ? fmt(c.endDate) : "open-ended"}</p>
                  </td>
                  <td className="py-4 px-6"><span className={`inline-flex px-3 py-1 text-xs font-bold rounded-lg ${badge[c.cStatus]}`}>{c.cStatus}</span></td>
                  <td className="py-4 px-6 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => openEdit(c)} className="p-2 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors" title="Edit contract terms">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {c.endDate && c.cStatus !== "Ended" && (
                        <button onClick={() => { setRenewing(c); setMonths(12); setError(""); }} className="inline-flex items-center gap-1 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 px-3 py-1.5 rounded-lg transition-colors">
                          <RefreshCw className="w-3.5 h-3.5" /> Renew
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">{rows.length ? "No contracts match your search." : "No staff yet. Add staff in the Directory."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h2 className="text-lg font-bold text-slate-800">Contract terms: {editing.firstName} {editing.lastName}</h2>
              <button onClick={() => setEditing(null)} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 space-y-4">
              {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm font-bold text-red-700" data-testid="contract-error">{error}</div>}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Start Date *</label>
                  <input name="startDate" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">End Date</label>
                  <input name="endDate" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
                  <p className="text-xs text-slate-500 mt-1">Leave empty for a permanent contract.</p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 font-bold text-sm rounded-xl">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white font-bold text-sm rounded-xl disabled:opacity-50">{saving ? "Saving..." : "Save Changes"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {renewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-800">Renew contract: {renewing.firstName} {renewing.lastName}</h2>
            <p className="text-sm text-slate-600">Current end date: <b>{fmt(renewing.endDate)}</b>. The new term starts from that date, or from today if it has already passed.</p>
            {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm font-bold text-red-700">{error}</div>}
            <select name="months" value={months} onChange={(e) => setMonths(Number(e.target.value))} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
              {[3, 6, 12, 24, 36].map((m) => <option key={m} value={m}>{m} months</option>)}
            </select>
            <div className="flex justify-end gap-2">
              <button onClick={() => setRenewing(null)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 font-bold text-sm rounded-xl">Cancel</button>
              <button onClick={doRenew} disabled={saving} className="px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white font-bold text-sm rounded-xl disabled:opacity-50">{saving ? "Saving..." : "Renew"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
