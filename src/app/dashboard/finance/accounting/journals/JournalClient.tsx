"use client";

import React, { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Search, Plus, ChevronRight, ChevronDown, X, Trash2, Undo2 } from "lucide-react";
import { createJournalEntry, reverseJournalEntry } from "./actions";

export type JournalRow = {
  id: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  status: string;
  sourceType: string | null;
  sourceLabel: string | null;
  postedBy: string;
  reversalOf: string | null;
  reversedBy: string | null;
  total: number;
  lines: { id: string; account: string; description: string | null; debit: number; credit: number }[];
};

type Account = { id: string; accountCode: string; accountName: string };
type Line = { accountId: string; debit: string; credit: string; description: string };
const blankLine = (): Line => ({ accountId: "", debit: "", credit: "", description: "" });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SOURCE_NAMES: Record<string, string> = { INVOICE: "Invoice", PAYMENT: "Receipt", REFUND: "Refund", MANUAL: "Manual", OTHER: "Legacy / none" };

export default function JournalClient({
  journals,
  accounts,
  sources,
  filters,
}: {
  journals: JournalRow[];
  accounts: Account[];
  sources: { value: string; count: number }[];
  filters: { q: string; source: string; page: number; pageSize: number; total: number };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [rows, setRows] = useState(journals);
  React.useEffect(() => setRows(journals), [journals]);
  const [search, setSearch] = useState(filters.q);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState({ description: "", entryDate: today() });
  const [lines, setLines] = useState<Line[]>([blankLine(), blankLine()]);
  const [reversing, setReversing] = useState<JournalRow | null>(null);
  const [reason, setReason] = useState("");
  const [revError, setRevError] = useState("");

  const go = (patch: Partial<{ q: string; source: string; page: number }>) => {
    const next = { q: filters.q, source: filters.source, page: 1, ...patch };
    const p = new URLSearchParams();
    if (next.q) p.set("q", next.q);
    if (next.source !== "ALL") p.set("source", next.source);
    if (next.page > 1) p.set("page", String(next.page));
    router.push(`${pathname}${p.toString() ? `?${p}` : ""}`);
  };

  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const balanced = Math.abs(totalDebit - totalCredit) < 0.005 && totalDebit > 0;

  const updateLine = (i: number, field: keyof Line, value: string) =>
    setLines((ls) =>
      ls.map((l, idx) => {
        if (idx !== i) return l;
        const n = { ...l, [field]: value };
        if (field === "debit" && Number(value) > 0) n.credit = "";
        if (field === "credit" && Number(value) > 0) n.debit = "";
        return n;
      }),
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!form.description.trim()) return setError("Description is required.");
    if (!form.entryDate) return setError("Entry date is required.");
    const used = lines.filter((l) => Number(l.debit) > 0 || Number(l.credit) > 0);
    if (used.some((l) => !l.accountId)) return setError("Select an account on every line with an amount.");
    if (used.length < 2) return setError("A journal needs at least two lines with amounts.");
    if (!balanced) return setError(`Debits (${money(totalDebit)}) must equal credits (${money(totalCredit)}).`);
    setLoading(true);
    try {
      const res = await createJournalEntry({
        description: form.description,
        entryDate: form.entryDate,
        lines: used.map((l) => ({ accountId: l.accountId, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0, description: l.description })),
      });
      if (!res.success) return setError(res.error);
      setIsModalOpen(false);
      setForm({ description: "", entryDate: today() });
      setLines([blankLine(), blankLine()]);
      setNotice({ ok: true, text: `Journal ${res.entryNumber} posted.` });
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversing) return;
    if (!reason.trim()) return setRevError("Give a reason for the reversal.");
    setLoading(true);
    const res = await reverseJournalEntry(reversing.id, reason);
    setLoading(false);
    if (!res.success) return setRevError(res.error);
    const original = reversing.entryNumber;
    setRows((rs) => rs.map((r) => (r.id === reversing.id ? { ...r, reversedBy: res.entryNumber ?? "reversed" } : r)));
    setReversing(null);
    setReason("");
    setNotice({ ok: true, text: `${original} reversed by ${res.entryNumber}.` });
    router.refresh();
  };

  const pages = Math.max(1, Math.ceil(filters.total / filters.pageSize));

  return (
    <div className="space-y-6">
      {notice && (
        <div className={`px-4 py-3 rounded-xl text-sm font-semibold flex justify-between ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-5 flex flex-col md:flex-row gap-4 items-center justify-between">
        <form className="flex-1 flex flex-col sm:flex-row gap-4 w-full" onSubmit={(e) => { e.preventDefault(); go({ q: search.trim() }); }}>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search entry number or description, press Enter"
              className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900 font-medium shadow-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="px-4 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold text-sm shadow-sm" value={filters.source} onChange={(e) => go({ source: e.target.value })}>
            <option value="ALL">Source: All</option>
            {sources.map((s) => (
              <option key={s.value} value={s.value}>{SOURCE_NAMES[s.value] ?? s.value} ({s.count})</option>
            ))}
          </select>
        </form>
        <button onClick={() => { setError(""); setIsModalOpen(true); }} className="flex items-center justify-center gap-2 px-6 py-3 bg-primary-900 text-white rounded-xl font-bold text-sm hover:bg-primary-800 shadow-sm w-full md:w-auto">
          <Plus className="w-4 h-4" /> New Journal Entry
        </button>
      </div>

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col min-h-[400px]">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <h3 className="font-black text-slate-800 text-lg">Journal Entries</h3>
          <span className="text-sm font-medium text-slate-500">{filters.total.toLocaleString()} entries · page {filters.page} of {pages}</span>
        </div>
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-primary-900 text-xs uppercase font-bold text-white">
              <tr>
                <th className="px-4 py-4 w-8"></th>
                <th className="px-4 py-4">Entry</th>
                <th className="px-4 py-4">Date</th>
                <th className="px-4 py-4">Description</th>
                <th className="px-4 py-4">Source</th>
                <th className="px-4 py-4">Posted by</th>
                <th className="px-4 py-4 text-right">Amount (KSh)</th>
                <th className="px-4 py-4">Status</th>
                <th className="px-4 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={9} className="px-6 py-10 text-center text-slate-500">No journal entries found.</td></tr>
              ) : (
                rows.map((j) => (
                  <React.Fragment key={j.id}>
                    <tr className="hover:bg-slate-50 cursor-pointer" onClick={() => setExpanded(expanded === j.id ? null : j.id)}>
                      <td className="px-4 py-3">{expanded === j.id ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</td>
                      <td className="px-4 py-3 font-bold text-slate-800 whitespace-nowrap">{j.entryNumber}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{new Date(j.entryDate).toLocaleDateString("en-KE")}</td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{j.description}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs font-bold text-slate-500">{SOURCE_NAMES[j.sourceType ?? "OTHER"] ?? j.sourceType}</span>
                        {j.sourceLabel && <div className="text-xs text-slate-700">{j.sourceLabel}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">{j.postedBy}</td>
                      <td className="px-4 py-3 text-right font-black text-slate-800">{j.total.toLocaleString()}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold ${j.status === "POSTED" ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-600"}`}>{j.status}</span>
                        {j.reversalOf && <div className="text-[11px] text-amber-700 mt-1">Reverses {j.reversalOf}</div>}
                        {j.reversedBy && <div className="text-[11px] text-rose-700 mt-1">Reversed by {j.reversedBy}</div>}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        {j.sourceType === "MANUAL" && j.status === "POSTED" && !j.reversalOf && !j.reversedBy && (
                          <button onClick={() => { setRevError(""); setReason(""); setReversing(j); }} className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-800">
                            <Undo2 className="w-3.5 h-3.5" /> Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                    {expanded === j.id && (
                      <tr className="bg-slate-50/70">
                        <td></td>
                        <td colSpan={8} className="px-4 py-3">
                          {j.lines.length === 0 ? (
                            <p className="text-xs text-slate-500">This entry has no lines.</p>
                          ) : (
                            <table className="w-full text-xs">
                              <thead><tr className="text-slate-500"><th className="text-left py-1">Account</th><th className="text-left">Line note</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr></thead>
                              <tbody>
                                {j.lines.map((l) => (
                                  <tr key={l.id}>
                                    <td className="py-1 font-semibold text-slate-700">{l.account}</td>
                                    <td>{l.description ?? ""}</td>
                                    <td className="text-right">{l.debit ? money(l.debit) : "-"}</td>
                                    <td className="text-right">{l.credit ? money(l.credit) : "-"}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-slate-100 flex items-center justify-between text-sm text-slate-500">
          <span>Showing {rows.length} of {filters.total.toLocaleString()}</span>
          <div className="flex gap-1">
            <button disabled={filters.page <= 1} onClick={() => go({ page: filters.page - 1 })} className="px-3 py-1 border border-slate-200 bg-white rounded disabled:opacity-50">Prev</button>
            <button disabled={filters.page >= pages} onClick={() => go({ page: filters.page + 1 })} className="px-3 py-1 border border-slate-200 bg-white rounded disabled:opacity-50">Next</button>
          </div>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800">New Journal Entry</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X className="w-6 h-6" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              {error && <div className="mb-4 p-4 bg-red-50 text-red-700 rounded-xl text-sm font-medium" role="alert">{error}</div>}
              <form id="journal-form" onSubmit={handleSubmit} className="space-y-6" noValidate>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-slate-700">Description</label>
                    <input name="description" type="text" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50" placeholder="e.g. Accrued electricity for November" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-slate-700">Date</label>
                    <input name="entryDate" type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50" />
                  </div>
                </div>
                {accounts.length === 0 && <p className="text-sm text-amber-700">No active accounts. Set up the chart of accounts first.</p>}
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="font-bold text-slate-700">Lines</h3>
                    <button type="button" onClick={() => setLines([...lines, blankLine()])} className="text-sm font-bold text-primary-900 flex items-center gap-1"><Plus className="w-4 h-4" /> Add Line</button>
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3 font-bold">Account</th>
                          <th className="px-4 py-3 font-bold">Line note</th>
                          <th className="px-4 py-3 font-bold text-right w-32">Debit</th>
                          <th className="px-4 py-3 font-bold text-right w-32">Credit</th>
                          <th className="px-4 py-3 w-12"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {lines.map((line, i) => (
                          <tr key={i}>
                            <td className="px-4 py-2">
                              <select name={`account-${i}`} value={line.accountId} onChange={(e) => updateLine(i, "accountId", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white">
                                <option value="">Select Account</option>
                                {accounts.map((a) => <option key={a.id} value={a.id}>{a.accountCode} - {a.accountName}</option>)}
                              </select>
                            </td>
                            <td className="px-4 py-2"><input name={`note-${i}`} value={line.description} onChange={(e) => updateLine(i, "description", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200" /></td>
                            <td className="px-4 py-2"><input name={`debit-${i}`} type="number" min="0" step="0.01" value={line.debit} onChange={(e) => updateLine(i, "debit", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-right" placeholder="0.00" /></td>
                            <td className="px-4 py-2"><input name={`credit-${i}`} type="number" min="0" step="0.01" value={line.credit} onChange={(e) => updateLine(i, "credit", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-right" placeholder="0.00" /></td>
                            <td className="px-4 py-2 text-center">
                              <button type="button" onClick={() => lines.length > 2 && setLines(lines.filter((_, x) => x !== i))} disabled={lines.length <= 2} className="text-slate-400 hover:text-red-500 disabled:opacity-50 p-1"><Trash2 className="w-4 h-4" /></button>
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-bold">
                          <td colSpan={2} className="px-4 py-3 text-right text-slate-700">Totals{!balanced && totalDebit + totalCredit > 0 ? ` (difference ${money(Math.abs(totalDebit - totalCredit))})` : ""}:</td>
                          <td className={`px-4 py-3 text-right ${balanced ? "text-slate-800" : "text-red-600"}`}>{money(totalDebit)}</td>
                          <td className={`px-4 py-3 text-right ${balanced ? "text-slate-800" : "text-red-600"}`}>{money(totalCredit)}</td>
                          <td></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </form>
            </div>
            <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
              <button type="button" onClick={() => setIsModalOpen(false)} className="px-6 py-2.5 rounded-xl font-bold text-slate-600 hover:bg-slate-200">Cancel</button>
              <button type="submit" form="journal-form" disabled={loading} className="px-6 py-2.5 rounded-xl font-bold text-white bg-primary-900 hover:bg-primary-800 disabled:opacity-50">
                {loading ? "Saving..." : "Post Journal Entry"}
              </button>
            </div>
          </div>
        </div>
      )}

      {reversing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <form onSubmit={handleReverse} className="bg-white rounded-2xl p-6 max-w-md w-full shadow-xl space-y-4" noValidate>
            <h3 className="text-lg font-bold">Reverse {reversing.entryNumber}</h3>
            <p className="text-sm text-slate-500">A mirror entry dated today will be posted with debits and credits swapped.</p>
            {revError && <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-sm" role="alert">{revError}</div>}
            <input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="w-full border border-slate-200 rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setReversing(null)} className="px-4 py-2 font-bold text-slate-600">Cancel</button>
              <button type="submit" disabled={loading} className="px-4 py-2 font-bold text-white bg-rose-600 rounded-lg disabled:opacity-50">{loading ? "Saving..." : "Post Reversal"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
