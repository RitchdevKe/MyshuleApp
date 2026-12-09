"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, X, Trash2 } from "lucide-react";
import { ledgerBalanceAt, saveReconciliation, deleteReconciliation } from "./actions";

type Account = { id: string; label: string; linked: boolean };
type Txn = { id: string; bankAccountId: string; date: string; description: string; reference: string | null; amount: number; type: string };
type Hist = { id: string; account: string; statementDate: string; statementBalance: number; systemBalance: number; difference: number; status: string; items: number; by: string | null; at: string };

const fmt = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const input = "w-full px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary-500";

export default function ReconciliationClient({ accounts, transactions, history }: { accounts: Account[]; transactions: Txn[]; history: Hist[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [bankId, setBankId] = useState(accounts[0]?.id ?? "");
  const [date, setDate] = useState(today());
  const [stmt, setStmt] = useState("");
  const [ledger, setLedger] = useState<number | null>(null);
  const [cleared, setCleared] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    setLedger(null);
    if (bankId && date) ledgerBalanceAt(bankId, date).then((r) => live && setLedger(r.balance));
    return () => { live = false; };
  }, [bankId, date, history]);

  const items = useMemo(() => transactions.filter((t) => t.bankAccountId === bankId && t.date.slice(0, 10) <= date), [transactions, bankId, date]);
  const unclearedIn = items.filter((t) => !cleared.has(t.id) && t.type === "IN").reduce((s, t) => s + t.amount, 0);
  const unclearedOut = items.filter((t) => !cleared.has(t.id) && t.type === "OUT").reduce((s, t) => s + t.amount, 0);
  const stmtNum = stmt === "" ? null : Number(stmt);
  const adjusted = stmtNum === null ? null : stmtNum + unclearedIn - unclearedOut;
  const diff = adjusted === null || ledger === null ? null : Math.round((adjusted - ledger) * 100) / 100;

  const toggle = (id: string) => setCleared((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const save = () =>
    start(async () => {
      const res = await saveReconciliation({ bankAccountId: bankId, statementDate: date, statementBalance: stmt === "" ? NaN : Number(stmt), clearedIds: Array.from(cleared) });
      if (res.success) {
        setErrors({});
        setCleared(new Set());
        setStmt("");
        setNotice({ ok: true, text: res.message });
        router.refresh();
      } else {
        setErrors(("fieldErrors" in res && res.fieldErrors) || {});
        setNotice({ ok: false, text: res.error });
      }
    });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black text-slate-800">Bank Reconciliation</h2>
        <p className="text-sm font-medium text-slate-500 mt-1">Enter the closing balance from the bank statement, tick the items that appear on it, and compare with the ledger balance of the account.</p>
      </div>

      {notice && (
        <div role="status" data-notice={notice.ok ? "ok" : "error"} className={`flex justify-between items-center px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
          <span>{notice.text}</span><button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="py-12 text-center text-slate-500">No active bank accounts. Add one under Bank Accounts first.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1" htmlFor="rec-bank">Bank account</label>
              <select id="rec-bank" className={input} value={bankId} onChange={(e) => { setBankId(e.target.value); setCleared(new Set()); }}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1" htmlFor="rec-date">Statement date</label>
              <input id="rec-date" type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
              {errors.statementDate && <p className="text-xs text-rose-600 font-semibold mt-1">{errors.statementDate}</p>}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1" htmlFor="rec-stmt">Statement closing balance</label>
              <input id="rec-stmt" type="number" step="0.01" className={input} value={stmt} onChange={(e) => setStmt(e.target.value)} placeholder="e.g. 250000" />
              {errors.statementBalance && <p className="text-xs text-rose-600 font-semibold mt-1" data-error="statementBalance">{errors.statementBalance}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              ["Statement balance", stmtNum === null ? "-" : fmt(stmtNum)],
              ["+ Uncleared deposits", fmt(unclearedIn)],
              ["- Uncleared payments", fmt(unclearedOut)],
              ["Ledger balance", ledger === null ? "..." : fmt(ledger)],
              ["Difference", diff === null ? "-" : fmt(diff)],
            ].map(([k, v]) => (
              <div key={k} className={`p-4 rounded-2xl border ${k === "Difference" ? (diff === 0 ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200") : "bg-slate-50 border-slate-100"}`}>
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{k}</p>
                <p className="text-lg font-black text-slate-800" data-summary={k}>KSh {v}</p>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
              <h3 className="font-bold text-slate-800">Unreconciled bank transactions up to the statement date</h3>
              <button onClick={() => setCleared(new Set(items.map((t) => t.id)))} className="text-xs font-bold text-primary-900 hover:underline">Tick all</button>
            </div>
            <table className="w-full text-left text-sm">
              <tbody className="divide-y divide-slate-100">
                {items.map((t) => (
                  <tr key={t.id} className={cleared.has(t.id) ? "bg-emerald-50/40" : ""}>
                    <td className="px-4 py-3 w-10"><input type="checkbox" aria-label={`Cleared ${t.description}`} checked={cleared.has(t.id)} onChange={() => toggle(t.id)} /></td>
                    <td className="px-4 py-3"><p className="font-bold text-slate-800">{t.description}</p><p className="text-xs text-slate-500">{new Date(t.date).toLocaleDateString("en-KE")} • {t.reference || "No ref"}</p></td>
                    <td className={`px-4 py-3 text-right font-black ${t.type === "IN" ? "text-emerald-600" : "text-slate-800"}`}>{t.type === "IN" ? "+" : "-"}{fmt(t.amount)}</td>
                  </tr>
                ))}
                {items.length === 0 && <tr><td className="px-4 py-8 text-center text-slate-500">No unreconciled transactions for this account up to this date.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">The ledger balance includes every posted journal line on the account&apos;s ledger account (bank transactions, and fee receipts if the account is linked to the main Bank account 1010).</p>
          <button onClick={save} disabled={pending || !bankId} className="px-6 py-3 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Save Reconciliation"}</button>
        </>
      )}

      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50"><h3 className="font-bold text-slate-800">Reconciliation history</h3></div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80"><tr>{["Account", "Statement date", "Statement", "Ledger", "Difference", "Items", "Status", "By", ""].map((h) => <th key={h} className="px-4 py-2 text-xs font-bold text-slate-500 uppercase">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h) => (
                <tr key={h.id} data-rec={h.account}>
                  <td className="px-4 py-2 font-bold">{h.account}</td>
                  <td className="px-4 py-2">{new Date(h.statementDate).toLocaleDateString("en-KE")}</td>
                  <td className="px-4 py-2">{fmt(h.statementBalance)}</td>
                  <td className="px-4 py-2">{fmt(h.systemBalance)}</td>
                  <td className={`px-4 py-2 font-bold ${h.difference === 0 ? "text-emerald-600" : "text-amber-700"}`}>{fmt(h.difference)}</td>
                  <td className="px-4 py-2">{h.items}</td>
                  <td className="px-4 py-2">{h.status === "COMPLETED" ? <span className="inline-flex items-center gap-1 text-emerald-700 font-bold"><CheckCircle2 className="w-3 h-3" />Completed</span> : <span className="text-amber-700 font-bold">Draft</span>}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">{h.by ?? "-"}<br />{new Date(h.at).toLocaleString("en-KE")}</td>
                  <td className="px-4 py-2">
                    {h.status !== "COMPLETED" && (
                      <button aria-label="Delete draft reconciliation" disabled={pending} onClick={() => confirm("Remove this draft reconciliation? Its items become unreconciled again.") && start(async () => { const r = await deleteReconciliation(h.id); setNotice({ ok: r.success, text: r.success ? r.message : r.error }); router.refresh(); })} className="p-1.5 text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </td>
                </tr>
              ))}
              {history.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">No reconciliations saved yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
