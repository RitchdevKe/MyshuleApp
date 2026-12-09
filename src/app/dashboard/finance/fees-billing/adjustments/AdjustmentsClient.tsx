"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, X, Search, CheckCircle2, Ban } from "lucide-react";
import { cancelInvoice, createAdjustment, searchInvoices } from "./actions";

type Adjustment = {
  id: string;
  description: string;
  amount: number;
  createdAt: string | null;
  addedBy: string | null;
  invoice: { invoiceNumber: string; student: { firstName: string; lastName: string } };
};

type Invoice = {
  id: string;
  invoiceNumber: string;
  issueDate: Date | string;
  subTotal: number;
  discount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: string;
  student: { firstName: string; lastName: string; admissionNumber: string };
  academicTerm: { name: string } | null;
};

const money = (n: number) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const statusStyle: Record<string, string> = {
  PAID: "bg-emerald-50 text-emerald-700",
  PARTIALLY_PAID: "bg-amber-50 text-amber-700",
  UNPAID: "bg-rose-50 text-rose-700",
  CANCELLED: "bg-slate-100 text-slate-500 line-through",
  DRAFT: "bg-slate-100 text-slate-600",
};

export default function AdjustmentsClient({ adjustments, invoices }: { adjustments: Adjustment[]; invoices: Invoice[] }) {
  const router = useRouter();
  const [list, setList] = useState<Invoice[]>(invoices);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [adjusting, setAdjusting] = useState<Invoice | null>(null);
  const [kind, setKind] = useState<"CHARGE" | "CREDIT">("CREDIT");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [cancelling, setCancelling] = useState<Invoice | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      const rows = await searchInvoices(query);
      setList(rows as Invoice[]);
      setSearching(false);
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  const refreshList = async () => setList((await searchInvoices(query)) as Invoice[]);

  const openAdjust = (inv: Invoice) => {
    setAdjusting(inv);
    setKind("CREDIT");
    setDescription("");
    setAmount("");
    setModalError(null);
  };

  const delta = (kind === "CHARGE" ? 1 : -1) * (Number(amount) || 0);
  const newTotal = adjusting ? adjusting.totalAmount + delta : 0;
  const newBalance = adjusting ? newTotal - adjusting.amountPaid : 0;

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjusting) return;
    setModalError(null);
    if (!description.trim()) return setModalError("Enter a description for the adjustment.");
    if (!(Number(amount) > 0)) return setModalError("Enter an amount greater than zero.");
    setSaving(true);
    const res = await createAdjustment({ invoiceId: adjusting.id, kind, description, amount: Number(amount) });
    setSaving(false);
    if (!res.success) return setModalError(res.error ?? "Failed to save the adjustment.");
    if (res.invoice) setList((prev) => prev.map((i) => (i.id === res.invoice!.id ? { ...i, ...res.invoice } : i)));
    setNotice(res.message ?? "Adjustment saved.");
    setError(null);
    setAdjusting(null);
    router.refresh();
  };

  const submitCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelling) return;
    setModalError(null);
    if (!reason.trim()) return setModalError("Enter a reason for cancelling the invoice.");
    setSaving(true);
    const res = await cancelInvoice(cancelling.id, reason);
    setSaving(false);
    if (!res.success) return setModalError(res.error ?? "Failed to cancel the invoice.");
    setList((prev) => prev.map((i) => (i.id === cancelling.id ? { ...i, status: "CANCELLED", balanceDue: 0 } : i)));
    setNotice(res.message ?? "Invoice cancelled.");
    setError(null);
    setCancelling(null);
    router.refresh();
    refreshList();
  };

  return (
    <div className="space-y-6">
      <div className="bg-white/80 backdrop-blur-lg rounded-3xl border border-slate-200/80 shadow-sm p-6 flex flex-col md:flex-row md:items-center gap-5">
        <div className="w-14 h-14 bg-blue-50 text-blue-500 rounded-full flex items-center justify-center shrink-0">
          <ArrowRightLeft className="w-7 h-7" />
        </div>
        <div className="flex-1">
          <h3 className="text-xl font-black text-slate-800">Debit &amp; Credit Notes</h3>
          <p className="text-sm text-slate-500 font-medium">
            Find an invoice, then add a charge (debit note) or a credit, or cancel it. Each change updates the invoice and is posted to the ledger.
          </p>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-semibold border border-emerald-100" role="status">
          <CheckCircle2 className="w-4 h-4" /> {notice}
        </div>
      )}
      {error && <div className="p-3 bg-red-50 text-red-600 rounded-xl text-sm font-medium border border-red-100" role="alert">{error}</div>}

      <div className="bg-white/80 backdrop-blur-lg rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center gap-3">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" id="adj-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search invoice no, student name or ADM no..."
              className="w-full pl-11 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary-900" />
          </div>
          {searching && <span className="text-xs text-slate-400">Searching...</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 font-black border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Term</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-slate-500">{query ? "No invoices match your search." : "No invoices yet."}</td></tr>
              ) : (
                list.map((inv) => (
                  <tr key={inv.id} data-invoice={inv.invoiceNumber} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-bold text-slate-700">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3 text-slate-600">{inv.student.firstName} {inv.student.lastName} <span className="text-xs text-slate-400">{inv.student.admissionNumber}</span></td>
                    <td className="px-4 py-3 text-slate-500">{inv.academicTerm?.name ?? "-"}</td>
                    <td className="px-4 py-3 text-right font-semibold">{money(inv.totalAmount)}</td>
                    <td className="px-4 py-3 text-right text-emerald-600">{money(inv.amountPaid)}</td>
                    <td className="px-4 py-3 text-right font-black">{money(inv.balanceDue)}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-black ${statusStyle[inv.status] ?? ""}`}>{inv.status.replace("_", " ")}</span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {inv.status !== "CANCELLED" && (
                        <>
                          <button onClick={() => openAdjust(inv)} className="px-3 py-1.5 text-xs font-bold text-primary-700 hover:bg-primary-50 rounded-lg">Adjust</button>
                          <button onClick={() => { setCancelling(inv); setReason(""); setModalError(null); }} className="px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg">Cancel</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white/80 backdrop-blur-lg rounded-3xl border border-slate-200/80 shadow-sm p-6">
        <h4 className="text-lg font-bold text-slate-800 mb-4">Recent Adjustments</h4>
        {adjustments.length === 0 ? (
          <p className="text-sm text-slate-500">No adjustments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Added by</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {adjustments.map((adj) => (
                  <tr key={adj.id}>
                    <td className="px-4 py-3 text-slate-500">{adj.createdAt ? new Date(adj.createdAt).toLocaleDateString("en-GB") : "-"}</td>
                    <td className="px-4 py-3 font-medium text-slate-700">{adj.invoice.invoiceNumber}</td>
                    <td className="px-4 py-3 text-slate-600">{adj.invoice.student.firstName} {adj.invoice.student.lastName}</td>
                    <td className="px-4 py-3 text-slate-600">{adj.description}</td>
                    <td className="px-4 py-3 text-slate-500">{adj.addedBy ?? "-"}</td>
                    <td className={`px-4 py-3 text-right font-semibold ${adj.amount < 0 ? "text-green-600" : "text-red-600"}`}>
                      {adj.amount < 0 ? "-" : "+"}KSh {Math.abs(adj.amount).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adjusting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-md p-6 relative">
            <button onClick={() => setAdjusting(null)} aria-label="Close" className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            <h3 className="text-xl font-bold text-slate-800 mb-1">Adjust {adjusting.invoiceNumber}</h3>
            <p className="text-sm text-slate-500 mb-5">{adjusting.student.firstName} {adjusting.student.lastName} · total KSh {money(adjusting.totalAmount)} · paid KSh {money(adjusting.amountPaid)}</p>
            <form onSubmit={submitAdjust} noValidate className="space-y-4">
              {modalError && <div className="p-3 bg-red-50 text-red-600 rounded-lg text-sm font-medium" role="alert">{modalError}</div>}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1" htmlFor="adj-kind">Type</label>
                <select id="adj-kind" value={kind} onChange={(e) => setKind(e.target.value as "CHARGE" | "CREDIT")} className="w-full px-4 py-2 border border-slate-200 rounded-xl bg-white">
                  <option value="CREDIT">Credit note (reduce what the student owes)</option>
                  <option value="CHARGE">Debit note (extra charge / penalty)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1" htmlFor="adj-desc">Description</label>
                <input id="adj-desc" type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Overcharged lunch fee"
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl outline-none" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1" htmlFor="adj-amount">Amount (KSh)</label>
                <input id="adj-amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-4 py-2 border border-slate-200 rounded-xl outline-none" />
              </div>
              {Number(amount) > 0 && (
                <p className="text-sm text-slate-600" data-testid="adj-preview">New total KSh {money(newTotal)} · new balance KSh {money(newBalance)}</p>
              )}
              <div className="pt-2 flex justify-end gap-3">
                <button type="button" onClick={() => setAdjusting(null)} className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white font-semibold rounded-xl disabled:opacity-50">
                  {saving ? "Saving..." : "Save Adjustment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {cancelling && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-md p-6 relative">
            <button onClick={() => setCancelling(null)} aria-label="Close" className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            <h3 className="text-xl font-bold text-slate-800 mb-1 flex items-center gap-2"><Ban className="w-5 h-5 text-red-500" /> Cancel {cancelling.invoiceNumber}</h3>
            <p className="text-sm text-slate-500 mb-5">KSh {money(cancelling.totalAmount)} for {cancelling.student.firstName} {cancelling.student.lastName}. The invoice and its ledger postings are reversed. Invoices with payments cannot be cancelled.</p>
            <form onSubmit={submitCancel} noValidate className="space-y-4">
              {modalError && <div className="p-3 bg-red-50 text-red-600 rounded-lg text-sm font-medium" role="alert">{modalError}</div>}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1" htmlFor="cancel-reason">Reason</label>
                <input id="cancel-reason" type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Billed in error"
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl outline-none" />
              </div>
              <div className="pt-2 flex justify-end gap-3">
                <button type="button" onClick={() => setCancelling(null)} className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl">Keep invoice</button>
                <button type="submit" disabled={saving} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-xl disabled:opacity-50">
                  {saving ? "Saving..." : "Cancel Invoice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
