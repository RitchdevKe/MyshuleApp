"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Coins, Plus, Wallet, FileText, X, Trash2, Pencil } from "lucide-react";
import { createPettyCashAccount, topUpFloat, logExpense, voidPettyCashTransaction, updatePettyCashAccount } from "./actions";

type Box = { id: string; name: string; balance: number; isActive: boolean; spentThisMonth: number };
type Txn = { id: string; accountId: string; accountName: string; type: string; amount: number; description: string; date: string; by: string | null };
type Opt = { value: string; label: string };
type Res = { success: true; message: string } | { success: false; error: string; fieldErrors?: Record<string, string> };

const fmt = (n: number) => n.toLocaleString("en-KE", { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const input = "w-full px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary-500";
const CATEGORIES = ["Office Supplies", "Transport", "Meals & Refreshments", "Repairs & Maintenance", "Cleaning", "Postage & Courier", "Other"];

function F({ id, title, errors, children }: { id: string; title: string; errors: Record<string, string>; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">{title}</label>
      {children}
      {errors[id] && <p className="text-xs font-semibold text-rose-600 mt-1" data-error={id}>{errors[id]}</p>}
    </div>
  );
}

function Modal({ title, onClose, formError, children }: { title: string; onClose: () => void; formError: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-5"><h3 className="text-lg font-black text-slate-800">{title}</h3><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-slate-400" /></button></div>
        {children}
        {formError && <p className="text-sm font-bold text-rose-600 mt-3" data-form-error>{formError}</p>}
      </div>
    </div>
  );
}

export function PettyCashClient({ accounts, transactions, expenseAccounts, sources, ledgerBalance }: { accounts: Box[]; transactions: Txn[]; expenseAccounts: { id: string; label: string }[]; sources: Opt[]; ledgerBalance: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [boxId, setBoxId] = useState(accounts.find((a) => a.isActive)?.id ?? accounts[0]?.id ?? "");
  const [modal, setModal] = useState<null | "new" | "topup" | "expense" | "edit">(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [nb, setNb] = useState({ name: "", openingFloat: "", source: "CASH", date: today() });
  const [tu, setTu] = useState({ amount: "", source: "CASH", date: today(), description: "" });
  const [ex, setEx] = useState({ amount: "", description: "", category: CATEGORIES[0], requestedBy: "", date: today(), expenseAccountId: "" });
  const [ed, setEd] = useState({ name: "", isActive: true });

  const box = accounts.find((a) => a.id === boxId) ?? null;
  const boxTx = transactions.filter((t) => t.accountId === boxId);
  const totalBoxes = accounts.reduce((s, a) => s + a.balance, 0);

  const open = (m: typeof modal) => { setErrors({}); setFormError(""); setModal(m); };
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setErrors({});
      setFormError("");
      let res: Res;
      try { res = await fn(); } catch { res = { success: false, error: "The server did not respond. Please try again." }; }
      if (res.success) { setModal(null); setNotice({ ok: true, text: res.message }); after?.(); router.refresh(); }
      else { setErrors(res.fieldErrors ?? {}); if (modal) setFormError(res.error); else setNotice({ ok: false, text: res.error }); }
    });


  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800">Petty Cash</h2>
          <p className="text-sm font-medium text-slate-500 mt-1">Every top-up and expense is posted to the ledger (Petty Cash 1005).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {accounts.length > 0 && (
            <select aria-label="Petty cash box" value={boxId} onChange={(e) => setBoxId(e.target.value)} className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold">
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.isActive ? "" : " (closed)"}</option>)}
            </select>
          )}
          <button onClick={() => open("new")} className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold"><Plus className="w-4 h-4" /> New Box</button>
          <button onClick={() => open("topup")} disabled={!box?.isActive} className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold disabled:opacity-50"><Wallet className="w-4 h-4" /> Top Up Float</button>
          <button onClick={() => open("expense")} disabled={!box?.isActive} className="flex items-center gap-2 px-4 py-2.5 bg-primary-900 text-white rounded-xl text-sm font-bold disabled:opacity-50"><FileText className="w-4 h-4" /> Log Expense</button>
        </div>
      </div>

      {notice && (
        <div role="status" data-notice={notice.ok ? "ok" : "error"} className={`flex justify-between items-center px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
          <span>{notice.text}</span><button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="py-12 text-center text-slate-500"><Coins className="w-10 h-10 mx-auto mb-3 text-slate-300" />No petty cash boxes yet. Create one with &quot;New Box&quot;.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-primary-900 text-white p-6 rounded-3xl">
              <div className="flex justify-between"><p className="text-xs font-bold uppercase text-primary-200">{box?.name} balance</p>
                {box && <button aria-label="Edit box" onClick={() => { setEd({ name: box.name, isActive: box.isActive }); open("edit"); }}><Pencil className="w-4 h-4 text-primary-200" /></button>}
              </div>
              <p className="text-3xl font-black mt-1" data-box-balance>KSh {fmt(box?.balance ?? 0)}</p>
            </div>
            <div className="bg-white border border-slate-200 p-6 rounded-3xl">
              <p className="text-xs font-bold uppercase text-slate-500">Spent this month ({box?.name})</p>
              <p className="text-3xl font-black text-slate-800 mt-1">KSh {fmt(box?.spentThisMonth ?? 0)}</p>
            </div>
            <div className="bg-white border border-slate-200 p-6 rounded-3xl">
              <p className="text-xs font-bold uppercase text-slate-500">Ledger 1005 vs all boxes</p>
              <p className="text-xl font-black text-slate-800 mt-1">KSh {fmt(ledgerBalance)} / KSh {fmt(totalBoxes)}</p>
              <p className={`text-xs font-bold mt-1 ${Math.abs(ledgerBalance - totalBoxes) < 0.01 ? "text-emerald-600" : "text-amber-700"}`}>{Math.abs(ledgerBalance - totalBoxes) < 0.01 ? "In agreement" : "Ledger and boxes differ (manual journals on 1005?)"}</p>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50"><tr>{["Date", "Description", "Amount", "By", ""].map((h) => <th key={h} className="px-4 py-3 text-xs font-bold text-slate-500 uppercase">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {boxTx.map((t) => (
                  <tr key={t.id} data-ptx={t.description}>
                    <td className="px-4 py-3 whitespace-nowrap">{new Date(t.date).toLocaleDateString("en-KE")}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{t.description}</td>
                    <td className={`px-4 py-3 font-black ${t.type === "IN" ? "text-emerald-600" : "text-slate-800"}`}>{t.type === "IN" ? "+" : "-"}{fmt(t.amount)}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{t.by ?? "-"}</td>
                    <td className="px-4 py-3 text-right"><button aria-label="Void transaction" disabled={pending} onClick={() => { const r = prompt("Reason for voiding (the journal will be reversed):"); if (r) run(() => voidPettyCashTransaction(t.id, r)); }} className="p-1.5 text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                ))}
                {boxTx.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No transactions in this box yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {modal === "new" && (
        <Modal title="New Petty Cash Box" onClose={() => setModal(null)} formError={formError}>
          <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => createPettyCashAccount({ name: nb.name, openingFloat: nb.openingFloat ? Number(nb.openingFloat) : undefined, source: nb.source, date: nb.date }), () => setNb({ name: "", openingFloat: "", source: "CASH", date: today() })); }}>
            <F id="name" title="Name" errors={errors}><input id="name" className={input} value={nb.name} onChange={(e) => setNb({ ...nb, name: e.target.value })} placeholder="e.g. Main Office Petty Cash" /></F>
            <F id="openingFloat" title="Opening float (optional)" errors={errors}><input id="openingFloat" type="number" min="0" step="0.01" className={input} value={nb.openingFloat} onChange={(e) => setNb({ ...nb, openingFloat: e.target.value })} /></F>
            <F id="source" title="Funded from" errors={errors}><select id="source" className={input} value={nb.source} onChange={(e) => setNb({ ...nb, source: e.target.value })}>{sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></F>
            <button type="submit" disabled={pending} className="w-full py-3 bg-primary-900 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Create Box"}</button>
          </form>
        </Modal>
      )}

      {modal === "topup" && box && (
        <Modal title={`Top Up ${box.name}`} onClose={() => setModal(null)} formError={formError}>
          <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => topUpFloat({ accountId: box.id, amount: Number(tu.amount), source: tu.source, date: tu.date, description: tu.description }), () => setTu({ ...tu, amount: "", description: "" })); }}>
            <F id="amount" title="Amount" errors={errors}><input id="amount" type="number" min="0.01" step="0.01" className={input} value={tu.amount} onChange={(e) => setTu({ ...tu, amount: e.target.value })} /></F>
            <F id="source" title="Funded from" errors={errors}><select id="source" className={input} value={tu.source} onChange={(e) => setTu({ ...tu, source: e.target.value })}>{sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></F>
            <F id="date" title="Date" errors={errors}><input id="date" type="date" className={input} value={tu.date} onChange={(e) => setTu({ ...tu, date: e.target.value })} /></F>
            <F id="description" title="Note (optional)" errors={errors}><input id="description" className={input} value={tu.description} onChange={(e) => setTu({ ...tu, description: e.target.value })} /></F>
            <button type="submit" disabled={pending} className="w-full py-3 bg-primary-900 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Top Up & Post"}</button>
          </form>
        </Modal>
      )}

      {modal === "expense" && box && (
        <Modal title={`Log Expense from ${box.name}`} onClose={() => setModal(null)} formError={formError}>
          <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => logExpense({ accountId: box.id, amount: Number(ex.amount), description: ex.description, category: ex.category, requestedBy: ex.requestedBy, date: ex.date, expenseAccountId: ex.expenseAccountId || undefined }), () => setEx({ ...ex, amount: "", description: "", requestedBy: "" })); }}>
            <p className="text-xs font-bold text-slate-500">Available: KSh {fmt(box.balance)}</p>
            <F id="amount" title="Amount" errors={errors}><input id="amount" type="number" min="0.01" step="0.01" className={input} value={ex.amount} onChange={(e) => setEx({ ...ex, amount: e.target.value })} /></F>
            <F id="description" title="Description" errors={errors}><input id="description" className={input} value={ex.description} onChange={(e) => setEx({ ...ex, description: e.target.value })} /></F>
            <div className="grid grid-cols-2 gap-3">
              <F id="category" title="Category" errors={errors}><select id="category" className={input} value={ex.category} onChange={(e) => setEx({ ...ex, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></F>
              <F id="date" title="Date" errors={errors}><input id="date" type="date" className={input} value={ex.date} onChange={(e) => setEx({ ...ex, date: e.target.value })} /></F>
            </div>
            <F id="requestedBy" title="Requested by" errors={errors}><input id="requestedBy" className={input} value={ex.requestedBy} onChange={(e) => setEx({ ...ex, requestedBy: e.target.value })} /></F>
            <F id="expenseAccountId" title="Expense account" errors={errors}>
              <select id="expenseAccountId" className={input} value={ex.expenseAccountId} onChange={(e) => setEx({ ...ex, expenseAccountId: e.target.value })}>
                <option value="">5000 General Expenses (default)</option>
                {expenseAccounts.filter((a) => !a.label.startsWith("5000 ")).map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </F>
            <button type="submit" disabled={pending} className="w-full py-3 bg-primary-900 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Record & Post"}</button>
          </form>
        </Modal>
      )}

      {modal === "edit" && box && (
        <Modal title="Edit Petty Cash Box" onClose={() => setModal(null)} formError={formError}>
          <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => updatePettyCashAccount(box.id, ed)); }}>
            <F id="name" title="Name" errors={errors}><input id="name" className={input} value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} /></F>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-600"><input type="checkbox" checked={ed.isActive} onChange={(e) => setEd({ ...ed, isActive: e.target.checked })} /> Open (uncheck to close the box)</label>
            <button type="submit" disabled={pending} className="w-full py-3 bg-primary-900 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Save"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
