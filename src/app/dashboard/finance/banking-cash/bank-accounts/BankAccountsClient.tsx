"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Landmark, ArrowUpRight, ArrowDownLeft, Plus, ArrowRightLeft, Pencil, Trash2, X, Receipt } from "lucide-react";
import { addBankAccount, updateBankAccount, deleteBankAccount, recordBankTransaction, recordTransfer, deleteBankTransaction, type BankTxnKind } from "./actions";

type Account = {
  id: string; bankName: string; accountName: string; accountNumber: string; branchName: string | null; swiftCode: string | null;
  currency: string; isActive: boolean; ledgerLabel: string | null; isSystemLedger: boolean; balance: number; in30d: number; out30d: number; addedBy: string | null;
};
type Txn = { id: string; bankAccountId: string; accountName: string; type: string; amount: number; description: string; reference: string | null; date: string; isReconciled: boolean; addedBy: string | null };
type Ledger = { id: string; label: string; type: string; systemKey: string | null };
type Res = { success: true; message: string } | { success: false; error: string; fieldErrors?: Record<string, string> };

const today = () => new Date().toISOString().slice(0, 10);
const fmt = (n: number) => n.toLocaleString("en-KE", { maximumFractionDigits: 2 });
const input = "w-full px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary-500";
const label = "block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1";

function Field({ name, title, errors, children }: { name: string; title: string; errors: Record<string, string>; children: React.ReactNode }) {
  return (
    <div>
      <label className={label} htmlFor={name}>{title}</label>
      {children}
      {errors[name] && <p className="text-xs font-semibold text-rose-600 mt-1" data-error={name}>{errors[name]}</p>}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-lg font-black text-slate-800">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const emptyAcc = { bankName: "", accountName: "", accountNumber: "", branchName: "", swiftCode: "", currency: "KES", ledgerMode: "SUB" as "SUB" | "SYSTEM", openingBalance: "", openingDate: today(), isActive: true };

export default function BankAccountsClient({ accounts, transactions, ledgerAccounts, systemBankTaken }: { accounts: Account[]; transactions: Txn[]; ledgerAccounts: Ledger[]; systemBankTaken: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [modal, setModal] = useState<null | "account" | "txn" | "transfer">(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [acc, setAcc] = useState(emptyAcc);
  const [txn, setTxn] = useState({ bankAccountId: "", kind: "DEPOSIT" as BankTxnKind, amount: "", date: today(), description: "", reference: "", contraAccountId: "" });
  const [trf, setTrf] = useState({ fromAccountId: "", toAccountId: "", amount: "", date: today(), description: "", reference: "" });
  const active = accounts.filter((a) => a.isActive);

  const open = (m: "account" | "txn" | "transfer") => { setErrors({}); setFormError(""); setModal(m); };
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setErrors({});
      setFormError("");
      let res: Res;
      try { res = await fn(); } catch { res = { success: false, error: "The server did not respond. Please try again." }; }
      if (res.success) {
        setModal(null);
        setNotice({ ok: true, text: res.message });
        after?.();
        router.refresh();
      } else {
        setErrors(res.fieldErrors ?? {});
        if (modal) setFormError(res.error);
        else setNotice({ ok: false, text: res.error });
      }
    });

  const submitAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...acc, openingBalance: acc.openingBalance ? Number(acc.openingBalance) : undefined };
    run(() => (editId ? updateBankAccount(editId, payload) : addBankAccount(payload)), () => { setAcc(emptyAcc); setEditId(null); });
  };
  const submitTxn = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => recordBankTransaction({ ...txn, amount: Number(txn.amount), contraAccountId: txn.contraAccountId || undefined }), () =>
      setTxn({ ...txn, amount: "", description: "", reference: "", contraAccountId: "" }));
  };
  const submitTrf = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => recordTransfer({ ...trf, amount: Number(trf.amount) }), () => setTrf({ fromAccountId: "", toAccountId: "", amount: "", date: today(), description: "", reference: "" }));
  };

  const contraHint = { DEPOSIT: "Default: 1000 Cash on Hand (cash banked)", WITHDRAWAL: "Default: 1000 Cash on Hand", CHARGE: "Default: 5000 General Expenses", INTEREST: "Default: 4100 Other Income" }[txn.kind];

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800">Bank Accounts</h2>
          <p className="text-sm font-medium text-slate-500">Balances are read from the general ledger (posted journal lines on each account&apos;s ledger account).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => open("transfer")} disabled={active.length < 2} className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold disabled:opacity-50">
            <ArrowRightLeft className="w-4 h-4" /> Record Transfer
          </button>
          <button onClick={() => { setTxn({ ...txn, bankAccountId: txn.bankAccountId || active[0]?.id || "" }); open("txn"); }} disabled={!active.length} className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold disabled:opacity-50">
            <Receipt className="w-4 h-4" /> Record Transaction
          </button>
          <button onClick={() => { setEditId(null); setAcc({ ...emptyAcc, ledgerMode: systemBankTaken ? "SUB" : "SYSTEM" }); open("account"); }} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl text-sm font-bold shadow-md">
            <Plus className="w-4 h-4" /> Add Account
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" data-notice={notice.ok ? "ok" : "error"} className={`flex justify-between items-center px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {accounts.map((bank) => (
          <div key={bank.id} data-account={bank.accountNumber} className={`bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 ${bank.isActive ? "" : "opacity-60"}`}>
            <div className="flex justify-between items-start mb-5">
              <div className="flex items-center gap-4">
                <div className="p-4 rounded-2xl bg-primary-50 text-primary-900"><Landmark className="w-7 h-7" /></div>
                <div>
                  <h3 className="text-lg font-black text-slate-800">{bank.bankName} - {bank.accountName}</h3>
                  <p className="text-sm font-semibold text-slate-500">{bank.accountNumber}{bank.branchName ? ` • ${bank.branchName}` : ""}{!bank.isActive && " • INACTIVE"}</p>
                  <p className="text-xs text-slate-400 mt-0.5">Ledger: {bank.ledgerLabel ?? "not linked"}{bank.addedBy ? ` • Added by ${bank.addedBy}` : ""}</p>
                </div>
              </div>
              <div className="flex gap-1">
                <button title="Edit" aria-label={`Edit ${bank.accountNumber}`} onClick={() => { setEditId(bank.id); setAcc({ ...emptyAcc, bankName: bank.bankName, accountName: bank.accountName, accountNumber: bank.accountNumber, branchName: bank.branchName ?? "", swiftCode: bank.swiftCode ?? "", currency: bank.currency, isActive: bank.isActive }); open("account"); }} className="p-2 text-slate-400 hover:text-primary-900 rounded-xl border border-slate-100"><Pencil className="w-4 h-4" /></button>
                <button title="Delete" aria-label={`Delete ${bank.accountNumber}`} disabled={pending} onClick={() => { if (confirm(`Delete ${bank.bankName} ${bank.accountNumber}? Accounts with transactions are deactivated instead.`)) run(() => deleteBankAccount(bank.id)); }} className="p-2 text-slate-400 hover:text-rose-600 rounded-xl border border-slate-100"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Ledger balance</p>
            <p className="text-3xl font-black text-slate-800 tracking-tight" data-balance>{bank.currency} {fmt(bank.balance)}</p>
            {bank.isSystemLedger && <p className="text-xs text-slate-500 mt-1">Linked to the main Bank account 1010, so fee receipts paid by bank transfer or cheque are included.</p>}
            <div className="grid grid-cols-2 gap-4 pt-4 mt-4 border-t border-slate-100">
              <div className="flex items-center gap-2"><ArrowDownLeft className="w-4 h-4 text-emerald-600" /><span className="text-xs font-bold text-slate-500">In (30d, bank txns): {fmt(bank.in30d)}</span></div>
              <div className="flex items-center gap-2"><ArrowUpRight className="w-4 h-4 text-rose-600" /><span className="text-xs font-bold text-slate-500">Out (30d, bank txns): {fmt(bank.out30d)}</span></div>
            </div>
          </div>
        ))}
        {accounts.length === 0 && <div className="col-span-full py-12 text-center text-slate-500">No bank accounts yet. Add one to get started.</div>}
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 bg-slate-50/50">
          <h3 className="font-bold text-slate-800">Recent Bank Transactions</h3>
          <p className="text-xs font-medium text-slate-500 mt-1">Each one is posted to the ledger (source BANK_TXN). Removing one reverses its journal.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50/80">
              <tr>
                {["Transaction", "Account", "Amount", "Status", ""].map((h) => <th key={h} className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((tx) => (
                <tr key={tx.id} data-txn={tx.description}>
                  <td className="px-6 py-3">
                    <p className="text-sm font-bold text-slate-800">{tx.description}</p>
                    <p className="text-xs text-slate-500">{tx.reference || "-"} • {new Date(tx.date).toLocaleDateString("en-KE")}{tx.addedBy ? ` • by ${tx.addedBy}` : ""}</p>
                  </td>
                  <td className="px-6 py-3 text-sm font-semibold text-slate-700">{tx.accountName}</td>
                  <td className={`px-6 py-3 text-sm font-black ${tx.type === "IN" ? "text-emerald-600" : "text-slate-800"}`}>{tx.type === "IN" ? "+" : "-"} {fmt(tx.amount)}</td>
                  <td className="px-6 py-3"><span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase ${tx.isReconciled ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{tx.isReconciled ? "Reconciled" : "Unreconciled"}</span></td>
                  <td className="px-6 py-3 text-right">
                    {!tx.isReconciled && (
                      <button aria-label="Remove transaction" disabled={pending} onClick={() => { const r = prompt("Reason for removing this transaction (its journal will be reversed):"); if (r) run(() => deleteBankTransaction(tx.id, r)); }} className="p-2 text-slate-400 hover:text-rose-600 rounded-xl"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </td>
                </tr>
              ))}
              {transactions.length === 0 && <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-500">No bank transactions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {modal === "account" && (
        <Modal title={editId ? "Edit Bank Account" : "Add Bank Account"} onClose={() => setModal(null)}>
          <form onSubmit={submitAccount} className="space-y-4" noValidate>
            <Field name="bankName" title="Bank name" errors={errors}><input id="bankName" className={input} value={acc.bankName} onChange={(e) => setAcc({ ...acc, bankName: e.target.value })} placeholder="e.g. KCB Bank" /></Field>
            <Field name="accountName" title="Account name" errors={errors}><input id="accountName" className={input} value={acc.accountName} onChange={(e) => setAcc({ ...acc, accountName: e.target.value })} placeholder="e.g. Fees Collection" /></Field>
            <Field name="accountNumber" title="Account number" errors={errors}><input id="accountNumber" className={input} value={acc.accountNumber} onChange={(e) => setAcc({ ...acc, accountNumber: e.target.value })} placeholder="e.g. 1122334455" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field name="branchName" title="Branch" errors={errors}><input id="branchName" className={input} value={acc.branchName} onChange={(e) => setAcc({ ...acc, branchName: e.target.value })} /></Field>
              <Field name="currency" title="Currency" errors={errors}><input id="currency" className={input} value={acc.currency} onChange={(e) => setAcc({ ...acc, currency: e.target.value })} /></Field>
            </div>
            <Field name="swiftCode" title="SWIFT code" errors={errors}><input id="swiftCode" className={input} value={acc.swiftCode} onChange={(e) => setAcc({ ...acc, swiftCode: e.target.value })} /></Field>
            {!editId && (
              <>
                <Field name="ledgerMode" title="Ledger account" errors={errors}>
                  <select id="ledgerMode" className={input} value={acc.ledgerMode} onChange={(e) => setAcc({ ...acc, ledgerMode: e.target.value as "SUB" | "SYSTEM" })}>
                    <option value="SYSTEM" disabled={systemBankTaken}>Main Bank account 1010 (fee receipts by bank post here){systemBankTaken ? " - already linked" : ""}</option>
                    <option value="SUB">New ledger sub-account (1011, 1012...)</option>
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field name="openingBalance" title="Opening balance" errors={errors}><input id="openingBalance" type="number" min="0" step="0.01" className={input} value={acc.openingBalance} onChange={(e) => setAcc({ ...acc, openingBalance: e.target.value })} placeholder="0" /></Field>
                  <Field name="openingDate" title="As at" errors={errors}><input id="openingDate" type="date" className={input} value={acc.openingDate} onChange={(e) => setAcc({ ...acc, openingDate: e.target.value })} /></Field>
                </div>
              </>
            )}
            {editId && (
              <label className="flex items-center gap-2 text-sm font-bold text-slate-600"><input type="checkbox" checked={acc.isActive} onChange={(e) => setAcc({ ...acc, isActive: e.target.checked })} /> Active</label>
            )}
            {formError && <p className="text-sm font-bold text-rose-600" data-form-error>{formError}</p>}
            <button type="submit" disabled={pending} className="w-full py-3 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Save Account"}</button>
          </form>
        </Modal>
      )}

      {modal === "txn" && (
        <Modal title="Record Bank Transaction" onClose={() => setModal(null)}>
          <form onSubmit={submitTxn} className="space-y-4" noValidate>
            <Field name="bankAccountId" title="Bank account" errors={errors}>
              <select id="bankAccountId" className={input} value={txn.bankAccountId} onChange={(e) => setTxn({ ...txn, bankAccountId: e.target.value })}>
                <option value="">Select account...</option>
                {active.map((a) => <option key={a.id} value={a.id}>{a.bankName} - {a.accountName} ({a.accountNumber})</option>)}
              </select>
            </Field>
            <Field name="kind" title="Type" errors={errors}>
              <select id="kind" className={input} value={txn.kind} onChange={(e) => setTxn({ ...txn, kind: e.target.value as BankTxnKind, contraAccountId: "" })}>
                <option value="DEPOSIT">Deposit</option>
                <option value="WITHDRAWAL">Withdrawal</option>
                <option value="CHARGE">Bank charge</option>
                <option value="INTEREST">Interest earned</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field name="amount" title="Amount" errors={errors}><input id="amount" type="number" min="0.01" step="0.01" className={input} value={txn.amount} onChange={(e) => setTxn({ ...txn, amount: e.target.value })} /></Field>
              <Field name="date" title="Date" errors={errors}><input id="date" type="date" className={input} value={txn.date} onChange={(e) => setTxn({ ...txn, date: e.target.value })} /></Field>
            </div>
            <Field name="description" title="Description" errors={errors}><input id="description" className={input} value={txn.description} onChange={(e) => setTxn({ ...txn, description: e.target.value })} /></Field>
            <Field name="reference" title="Reference (optional)" errors={errors}><input id="reference" className={input} value={txn.reference} onChange={(e) => setTxn({ ...txn, reference: e.target.value })} /></Field>
            <Field name="contraAccountId" title="Other ledger account" errors={errors}>
              <select id="contraAccountId" className={input} value={txn.contraAccountId} onChange={(e) => setTxn({ ...txn, contraAccountId: e.target.value })}>
                <option value="">{contraHint}</option>
                {ledgerAccounts.map((l) => <option key={l.id} value={l.id}>{l.label} ({l.type})</option>)}
              </select>
            </Field>
            {formError && <p className="text-sm font-bold text-rose-600" data-form-error>{formError}</p>}
            <button type="submit" disabled={pending} className="w-full py-3 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Record & Post"}</button>
          </form>
        </Modal>
      )}

      {modal === "transfer" && (
        <Modal title="Record Transfer" onClose={() => setModal(null)}>
          <form onSubmit={submitTrf} className="space-y-4" noValidate>
            <Field name="fromAccountId" title="From account" errors={errors}>
              <select id="fromAccountId" className={input} value={trf.fromAccountId} onChange={(e) => setTrf({ ...trf, fromAccountId: e.target.value })}>
                <option value="">Select account...</option>
                {active.map((a) => <option key={a.id} value={a.id}>{a.bankName} - {a.accountName} ({a.accountNumber})</option>)}
              </select>
            </Field>
            <Field name="toAccountId" title="To account" errors={errors}>
              <select id="toAccountId" className={input} value={trf.toAccountId} onChange={(e) => setTrf({ ...trf, toAccountId: e.target.value })}>
                <option value="">Select account...</option>
                {active.map((a) => <option key={a.id} value={a.id}>{a.bankName} - {a.accountName} ({a.accountNumber})</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field name="amount" title="Amount" errors={errors}><input id="amount" type="number" min="0.01" step="0.01" className={input} value={trf.amount} onChange={(e) => setTrf({ ...trf, amount: e.target.value })} /></Field>
              <Field name="date" title="Date" errors={errors}><input id="date" type="date" className={input} value={trf.date} onChange={(e) => setTrf({ ...trf, date: e.target.value })} /></Field>
            </div>
            <Field name="description" title="Description" errors={errors}><input id="description" className={input} value={trf.description} onChange={(e) => setTrf({ ...trf, description: e.target.value })} /></Field>
            <Field name="reference" title="Reference (optional)" errors={errors}><input id="reference" className={input} value={trf.reference} onChange={(e) => setTrf({ ...trf, reference: e.target.value })} /></Field>
            {formError && <p className="text-sm font-bold text-rose-600" data-form-error>{formError}</p>}
            <button type="submit" disabled={pending} className="w-full py-3 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Complete Transfer"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
