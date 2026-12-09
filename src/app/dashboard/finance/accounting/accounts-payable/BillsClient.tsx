"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X, Search } from "lucide-react";
import { createBill, payBill, cancelBill } from "./actions";

export type BillRow = {
  id: string;
  supplier: string;
  ref: string;
  billDate: string;
  dueDate: string | null;
  amount: number;
  status: string;
  overdue: boolean;
  journal: string | null;
  paymentJournal: string | null;
  recordedBy: string | null;
};
type Account = { id: string; accountCode: string; accountName: string; accountType: string; systemKey: string | null };

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const k = (n: number) => `KSh ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export default function BillsClient({ bills, accounts, ledgerPayable, commitments }: { bills: BillRow[]; accounts: Account[]; ledgerPayable: number; commitments: { count: number; amount: number } }) {
  const router = useRouter();
  const defaultExpense = accounts.find((a) => a.systemKey === "GENERAL_EXPENSES")?.id ?? "";
  const blank = { vendorName: "", ref: "", amount: "", billDate: today(), dueDate: today(), expenseAccountId: defaultExpense, description: "" };
  const [rows, setRows] = useState(bills);
  React.useEffect(() => setRows(bills), [bills]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [err, setErr] = useState<{ field?: string; error: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [paying, setPaying] = useState<BillRow | null>(null);
  const [pay, setPay] = useState({ paymentDate: today(), method: "BANK_TRANSFER" });
  const [cancelling, setCancelling] = useState<BillRow | null>(null);
  const [reason, setReason] = useState("");

  const open = rows.filter((b) => b.status === "OPEN");
  const outstanding = open.reduce((s, b) => s + b.amount, 0);
  const overdue = open.filter((b) => b.overdue).reduce((s, b) => s + b.amount, 0);
  const shown = useMemo(
    () =>
      rows.filter((b) => {
        const st = b.status === "OPEN" && b.overdue ? "OVERDUE" : b.status;
        return (status === "ALL" || st === status || (status === "OPEN" && b.status === "OPEN")) && (!q || `${b.supplier} ${b.ref}`.toLowerCase().includes(q.toLowerCase()));
      }),
    [rows, q, status],
  );

  const submitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!form.vendorName.trim()) return setErr({ field: "vendorName", error: "Supplier name is required." });
    if (!form.ref.trim()) return setErr({ field: "ref", error: "Bill reference is required." });
    if (!(Number(form.amount) > 0)) return setErr({ field: "amount", error: "Amount must be greater than zero." });
    setSaving(true);
    const res = await createBill({ ...form, amount: Number(form.amount) });
    setSaving(false);
    if (!res.success) return setErr({ field: res.field, error: res.error });
    setNewOpen(false);
    setNotice({ ok: true, text: `Bill ${form.ref.trim()} recorded and posted to Accounts Payable.` });
    setForm(blank);
    router.refresh();
  };

  const submitPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paying) return;
    setSaving(true);
    const res = await payBill(paying.id, pay as any);
    setSaving(false);
    if (!res.success) return setErr({ error: res.error });
    setRows((rs) => rs.map((r) => (r.id === paying.id ? { ...r, status: "PAID" } : r)));
    setNotice({ ok: true, text: `Bill ${paying.ref} marked paid and posted.` });
    setPaying(null);
    router.refresh();
  };

  const submitCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelling) return;
    if (!reason.trim()) return setErr({ error: "Give a reason for cancelling." });
    setSaving(true);
    const res = await cancelBill(cancelling.id, reason);
    setSaving(false);
    if (!res.success) return setErr({ error: res.error });
    setRows((rs) => rs.map((r) => (r.id === cancelling.id ? { ...r, status: "CANCELLED" } : r)));
    setNotice({ ok: true, text: `Bill ${cancelling.ref} cancelled and its posting reversed.` });
    setCancelling(null);
    setReason("");
    router.refresh();
  };

  const input = (f: string) => `w-full px-4 py-2 border rounded-xl ${err?.field === f ? "border-rose-400" : "border-slate-200"}`;
  const fieldErr = (f: string) => (err?.field === f ? <p className="text-xs text-rose-600 mt-1">{err.error}</p> : null);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white/80 p-5 rounded-3xl border border-slate-200/80 shadow-sm">
          <p className="text-xs font-bold text-slate-500 uppercase mb-1">Open bills</p>
          <p className="text-2xl font-black text-slate-800">{k(outstanding)}</p>
          <p className="text-xs text-slate-500">{open.length} bills · ledger payable {k(ledgerPayable)}</p>
        </div>
        <div className="bg-rose-50/80 p-5 rounded-3xl border border-rose-100 shadow-sm">
          <p className="text-xs font-bold text-rose-500 uppercase mb-1">Overdue</p>
          <p className="text-2xl font-black text-rose-700">{k(overdue)}</p>
        </div>
        <div className="bg-white/80 p-5 rounded-3xl border border-slate-200/80 shadow-sm">
          <p className="text-xs font-bold text-slate-500 uppercase mb-1">Purchase orders not yet billed</p>
          <p className="text-2xl font-black text-slate-800">{k(commitments.amount)}</p>
          <p className="text-xs text-slate-500">{commitments.count} orders in Procurement</p>
        </div>
        <button onClick={() => { setErr(null); setForm(blank); setNewOpen(true); }} className="bg-primary-900 hover:bg-primary-800 p-5 rounded-3xl shadow-sm flex flex-col items-center justify-center gap-2 text-white">
          <Plus className="w-7 h-7" />
          <span className="font-bold">Record New Bill</span>
        </button>
      </div>

      {notice && (
        <div className={`px-4 py-3 rounded-xl text-sm font-semibold flex justify-between ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden min-h-[300px] flex flex-col">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row justify-between gap-4">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search suppliers or bill refs..." className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm" />
          </div>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-4 py-3 bg-white border border-slate-200 rounded-xl font-bold text-sm text-slate-600">
            <option value="ALL">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="OVERDUE">Overdue</option>
            <option value="PAID">Paid</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-primary-900 text-[11px] uppercase text-white font-black">
                <th className="p-4 pl-6">Supplier</th><th className="p-4">Bill Ref</th><th className="p-4">Dates</th><th className="p-4 text-right">Amount</th><th className="p-4">Ledger</th><th className="p-4 text-center">Status</th><th className="p-4"></th>
              </tr>
            </thead>
            <tbody className="text-sm text-slate-700 divide-y divide-slate-100">
              {shown.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-slate-500">No bills found. Click "Record New Bill" to add one.</td></tr>
              ) : shown.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/50">
                  <td className="p-4 pl-6 font-bold text-slate-800">{b.supplier}</td>
                  <td className="p-4">{b.ref}</td>
                  <td className="p-4 text-xs"><div>Billed {new Date(b.billDate).toLocaleDateString("en-KE")}</div><div className={b.overdue ? "text-rose-600 font-bold" : "text-slate-500"}>Due {b.dueDate ? new Date(b.dueDate).toLocaleDateString("en-KE") : "-"}</div></td>
                  <td className="p-4 text-right font-black">{k(b.amount)}</td>
                  <td className="p-4 text-xs">{b.journal ?? "Not posted"}{b.paymentJournal && <div>Paid: {b.paymentJournal}</div>}{b.recordedBy && <div className="text-slate-400">By {b.recordedBy}</div>}</td>
                  <td className="p-4 text-center">
                    <span className={`inline-flex px-2.5 py-1 rounded-md text-[11px] font-black uppercase ${b.status === "PAID" ? "bg-green-50 text-green-700" : b.status === "CANCELLED" ? "bg-slate-100 text-slate-500" : b.overdue ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>
                      {b.status === "OPEN" && b.overdue ? "Overdue" : b.status}
                    </span>
                  </td>
                  <td className="p-4 text-right whitespace-nowrap">
                    {b.status === "OPEN" && (
                      <>
                        <button onClick={() => { setErr(null); setPay({ paymentDate: today(), method: "BANK_TRANSFER" }); setPaying(b); }} className="text-xs font-bold text-emerald-700 mr-3">Pay</button>
                        <button onClick={() => { setErr(null); setReason(""); setCancelling(b); }} className="text-xs font-bold text-rose-600">Cancel</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {newOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={submitNew} noValidate className="bg-white rounded-3xl shadow-lg w-full max-w-md p-6 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center"><h2 className="text-xl font-bold">Record New Bill</h2><button type="button" onClick={() => setNewOpen(false)}><X className="w-5 h-5" /></button></div>
            {err && !err.field && <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-sm">{err.error}</div>}
            <div><label className="text-sm font-semibold">Supplier</label><input name="vendorName" value={form.vendorName} onChange={(e) => setForm({ ...form, vendorName: e.target.value })} className={input("vendorName")} />{fieldErr("vendorName")}</div>
            <div><label className="text-sm font-semibold">Bill reference (supplier invoice no.)</label><input name="ref" value={form.ref} onChange={(e) => setForm({ ...form, ref: e.target.value })} className={input("ref")} />{fieldErr("ref")}</div>
            <div><label className="text-sm font-semibold">Amount (KSh)</label><input name="amount" type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={input("amount")} />{fieldErr("amount")}</div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-sm font-semibold">Bill date</label><input name="billDate" type="date" value={form.billDate} onChange={(e) => setForm({ ...form, billDate: e.target.value })} className={input("billDate")} />{fieldErr("billDate")}</div>
              <div><label className="text-sm font-semibold">Due date</label><input name="dueDate" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={input("dueDate")} />{fieldErr("dueDate")}</div>
            </div>
            <div>
              <label className="text-sm font-semibold">Charge to account</label>
              <select name="expenseAccountId" value={form.expenseAccountId} onChange={(e) => setForm({ ...form, expenseAccountId: e.target.value })} className={input("expenseAccountId")}>
                <option value="">General Expenses (default)</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.accountCode} - {a.accountName} ({a.accountType.toLowerCase()})</option>)}
              </select>
              {fieldErr("expenseAccountId")}
            </div>
            <div><label className="text-sm font-semibold">Description (optional)</label><input name="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={input("description")} /></div>
            <button type="submit" disabled={saving} className="w-full bg-primary-900 text-white font-bold py-3 rounded-xl disabled:opacity-50">{saving ? "Saving..." : "Save Bill"}</button>
          </form>
        </div>
      )}

      {paying && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={submitPay} className="bg-white rounded-2xl p-6 w-full max-w-sm space-y-3">
            <h3 className="font-bold text-lg">Pay bill {paying.ref} ({k(paying.amount)})</h3>
            {err && <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-sm">{err.error}</div>}
            <input name="paymentDate" type="date" value={pay.paymentDate} onChange={(e) => setPay({ ...pay, paymentDate: e.target.value })} className="w-full border border-slate-200 rounded-lg px-3 py-2" />
            <select name="method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} className="w-full border border-slate-200 rounded-lg px-3 py-2">
              <option value="BANK_TRANSFER">Bank transfer</option><option value="CHEQUE">Cheque</option><option value="MOBILE_MONEY">Mobile money</option><option value="CASH">Cash</option>
            </select>
            <div className="flex justify-end gap-3"><button type="button" onClick={() => setPaying(null)} className="px-4 py-2 font-bold text-slate-600">Close</button><button disabled={saving} className="px-4 py-2 font-bold text-white bg-emerald-600 rounded-lg disabled:opacity-50">{saving ? "Saving..." : "Record Payment"}</button></div>
          </form>
        </div>
      )}

      {cancelling && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={submitCancel} noValidate className="bg-white rounded-2xl p-6 w-full max-w-sm space-y-3">
            <h3 className="font-bold text-lg">Cancel bill {cancelling.ref}</h3>
            {err && <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-sm">{err.error}</div>}
            <input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="w-full border border-slate-200 rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-3"><button type="button" onClick={() => setCancelling(null)} className="px-4 py-2 font-bold text-slate-600">Close</button><button disabled={saving} className="px-4 py-2 font-bold text-white bg-rose-600 rounded-lg disabled:opacity-50">{saving ? "Saving..." : "Cancel Bill"}</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
