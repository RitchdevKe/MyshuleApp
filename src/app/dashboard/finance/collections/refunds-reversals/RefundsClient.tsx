"use client";

import React, { useEffect, useState } from "react";
import { RefreshCcw, Plus, X, Undo2, Search } from "lucide-react";
import { findPayments, getRefunds, getReversals, processRefund } from "./actions";
import { reversePayment } from "../payments-receipts/actions";

type Refund = Awaited<ReturnType<typeof getRefunds>>[number];
type Reversal = Awaited<ReturnType<typeof getReversals>>[number];
type Found = Awaited<ReturnType<typeof findPayments>>[number];

const money = (n: number) => `KES ${Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 2 })}`;

export default function RefundsClient({ refunds: initialRefunds, reversals: initialReversals }: { refunds: Refund[]; reversals: Reversal[] }) {
  const [refunds, setRefunds] = useState(initialRefunds);
  const [reversals, setReversals] = useState(initialReversals);
  const [mode, setMode] = useState<"refund" | "reverse" | null>(null);
  const [notice, setNotice] = useState("");

  const done = async (msg: string) => {
    setMode(null);
    setNotice(msg);
    const [r, v] = await Promise.all([getRefunds(), getReversals()]);
    setRefunds(r);
    setReversals(v);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">Refunds & Reversals</h2>
          <p className="text-sm text-slate-500">Refund money back to a payer, or reverse a receipt that was entered by mistake.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setMode("reverse")} className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-xl font-bold text-sm">
            <Undo2 className="w-4 h-4" /> Reverse Receipt
          </button>
          <button onClick={() => setMode("refund")} className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-sm shadow-md">
            <Plus className="w-4 h-4" /> Initiate Refund
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex justify-between" role="status">
          <span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <h3 className="px-6 py-4 font-bold text-slate-800 border-b border-slate-100">Refunds ({refunds.length})</h3>
        {refunds.length === 0 ? (
          <div className="p-8 text-center">
            <div className="w-16 h-16 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center mx-auto mb-4"><RefreshCcw className="w-8 h-8" /></div>
            <p className="text-sm text-slate-500">No refunds yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr><th className="px-6 py-3">Date</th><th className="px-6 py-3">Amount</th><th className="px-6 py-3">Receipt</th><th className="px-6 py-3">Student</th><th className="px-6 py-3">Reason</th><th className="px-6 py-3">Recorded by</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {refunds.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3 text-slate-600">{new Date(r.refundDate).toLocaleDateString("en-KE")}</td>
                    <td className="px-6 py-3 font-bold text-slate-800">{money(r.amount)}</td>
                    <td className="px-6 py-3 text-slate-600">{r.receiptNumber}{r.invoiceNumber && <div className="text-xs text-slate-400">{r.invoiceNumber}</div>}</td>
                    <td className="px-6 py-3 text-slate-600">{r.studentName ? <><div className="font-medium text-slate-800">{r.studentName}</div><div className="text-xs">{r.admissionNumber}</div></> : "Unidentified"}</td>
                    <td className="px-6 py-3 text-slate-600 max-w-xs truncate" title={r.reason ?? ""}>{r.reason || "-"}</td>
                    <td className="px-6 py-3 text-slate-600">{r.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <h3 className="px-6 py-4 font-bold text-slate-800 border-b border-slate-100">Reversed receipts ({reversals.length})</h3>
        {reversals.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No receipts have been reversed.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr><th className="px-6 py-3">Receipt</th><th className="px-6 py-3">Amount</th><th className="px-6 py-3">Student</th><th className="px-6 py-3">Was applied to</th><th className="px-6 py-3">Reason</th><th className="px-6 py-3">Reversed by</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reversals.map((r) => (
                  <tr key={r.id}>
                    <td className="px-6 py-3 font-semibold">{r.receiptNumber}</td>
                    <td className="px-6 py-3">{money(r.amount)}</td>
                    <td className="px-6 py-3">{r.studentName ?? "Unidentified"}</td>
                    <td className="px-6 py-3">{r.invoiceNumber ?? "Credit"}</td>
                    <td className="px-6 py-3 text-slate-600">{r.reason || "-"}</td>
                    <td className="px-6 py-3 text-slate-600">{r.reversedBy}{r.reversedAt && <div className="text-xs text-slate-400">{new Date(r.reversedAt).toLocaleString("en-KE")}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {mode && <ActionModal mode={mode} onClose={() => setMode(null)} onDone={done} />}
    </div>
  );
}

function ActionModal({ mode, onClose, onDone }: { mode: "refund" | "reverse"; onClose: () => void; onDone: (msg: string) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Found[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<Found | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (picked || query.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => { setSearching(true); try { setHits(await findPayments(query)); } finally { setSearching(false); } }, 300);
    return () => clearTimeout(t);
  }, [query, picked]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!picked) return setError("Choose a payment.");
    if (!reason.trim()) return setError(mode === "refund" ? "Give a reason for the refund." : "Give a reason for the reversal.");
    setSaving(true);
    try {
      if (mode === "refund") {
        const amt = Number(amount);
        if (!(amt > 0)) return setError("Enter a refund amount greater than zero.");
        if (amt > picked.refundable) return setError(`You can refund at most ${money(picked.refundable)} on ${picked.receiptNumber}.`);
        const res = await processRefund({ paymentId: picked.id, amount: amt, reason });
        if (!res.success) return setError(res.error);
        onDone(`Refunded ${money(res.amount)} on ${res.receiptNumber}.${res.invoice ? ` Invoice ${res.invoice.invoiceNumber} balance is now ${money(res.invoice.balanceDue)}.` : ""}`);
      } else {
        const res = await reversePayment(picked.id, reason);
        if (!res.success) return setError(res.error);
        onDone(`Receipt ${res.receiptNumber} reversed (${money(res.amount)}, ${res.rows} line(s)). Invoice balances restored.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-sm";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-800">{mode === "refund" ? "Initiate Refund" : "Reverse Receipt"}</h3>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full text-slate-400" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={submit} className="p-6 space-y-4">
          <div className="relative">
            <label className="block text-sm font-semibold text-slate-700 mb-1">Payment</label>
            {picked ? (
              <div className="flex justify-between items-start px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                <div>
                  <b>{picked.receiptNumber}</b> - {money(picked.amount)} {picked.studentName ? `(${picked.studentName})` : ""}
                  <div className="text-xs text-slate-500">{picked.invoiceNumber ?? "Unallocated credit"} - refundable {money(picked.refundable)}</div>
                </div>
                <button type="button" onClick={() => { setPicked(null); setQuery(""); }} className="text-slate-400" aria-label="Change payment"><X className="w-4 h-4" /></button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input name="paymentSearch" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Receipt no, reference, invoice or student..." className={`${input} pl-9`} autoComplete="off" />
                </div>
                {searching && <p className="text-xs text-slate-400 mt-1">Searching...</p>}
                {!searching && query.trim().length >= 2 && hits.length === 0 && <p className="text-xs text-slate-400 mt-1">No refundable payments match.</p>}
                {hits.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
                    {hits.map((h) => (
                      <button type="button" key={h.id} data-payment-id={h.id} onClick={() => { setPicked(h); setAmount(String(h.refundable)); }} className="w-full text-left px-4 py-2 text-sm hover:bg-slate-50 border-b border-slate-50">
                        <b>{h.receiptNumber}</b> {money(h.amount)} <span className="text-slate-400">{new Date(h.paymentDate).toLocaleDateString("en-KE")}</span>
                        <div className="text-xs text-slate-500">{h.studentName ?? "Unidentified"} - {h.invoiceNumber ?? "credit"}{h.refunded > 0 ? ` - refunded ${money(h.refunded)}` : ""}</div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          {mode === "refund" && (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Amount (KES)</label>
              <input name="refundAmount" type="number" min="0.01" step="0.01" max={picked?.refundable} value={amount} onChange={(e) => setAmount(e.target.value)} className={input} />
            </div>
          )}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Reason</label>
            <textarea name="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={`${input} resize-none`}
              placeholder={mode === "refund" ? "e.g. Overpayment returned to parent" : "e.g. Recorded against the wrong student"} />
          </div>
          {mode === "reverse" && <p className="text-xs text-rose-600">Every line of the receipt is cancelled, its journal reversed and invoice balances restored. Receipts with refunds can't be reversed.</p>}
          {error && <p className="text-sm font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2" role="alert">{error}</p>}
          <div className="pt-2 flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-5 py-2.5 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl">Cancel</button>
            <button type="submit" disabled={saving} className={`px-5 py-2.5 text-white font-semibold rounded-xl shadow-md disabled:opacity-50 ${mode === "refund" ? "bg-slate-900 hover:bg-slate-800" : "bg-rose-600 hover:bg-rose-700"}`}>
              {saving ? "Saving..." : mode === "refund" ? "Process Refund" : "Reverse Receipt"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
