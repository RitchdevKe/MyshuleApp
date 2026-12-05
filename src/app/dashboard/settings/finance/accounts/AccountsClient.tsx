"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Plus, Trash2, CreditCard, Link, Pencil } from "lucide-react";
import {
  createBankAccount,
  updateBankAccount,
  deleteBankAccount,
  createPaymentGateway,
  updatePaymentGateway,
  deletePaymentGateway,
} from "@/app/actions/finance";

const EMPTY_BANK = { bankName: "", accountName: "", accountNumber: "", branchName: "", currency: "KES", isActive: true };
const EMPTY_GATEWAY = { providerName: "", paybillNumber: "", isActive: true };
const PROVIDERS = [
  { value: "MPESA", label: "M-Pesa" },
  { value: "AIRTEL_MONEY", label: "Airtel Money" },
  { value: "STRIPE", label: "Stripe" },
  { value: "PESAPAL", label: "Pesapal" },
];

export default function AccountsClient({ bankAccounts, paymentGateways }: { bankAccounts: any[]; paymentGateways: any[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [bankModal, setBankModal] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const [bank, setBank] = useState(EMPTY_BANK);
  const [gatewayModal, setGatewayModal] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const [gateway, setGateway] = useState(EMPTY_GATEWAY);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3000);
  };

  const openBank = (account: any | null) => {
    setBank(
      account
        ? {
            bankName: account.bankName,
            accountName: account.accountName,
            accountNumber: account.accountNumber,
            branchName: account.branchName || "",
            currency: account.currency || "KES",
            isActive: account.isActive,
          }
        : EMPTY_BANK
    );
    setError("");
    setBankModal({ open: true, id: account?.id || null });
  };

  const openGateway = (gw: any | null) => {
    setGateway(gw ? { providerName: gw.providerName, paybillNumber: gw.paybillNumber || "", isActive: gw.isActive } : EMPTY_GATEWAY);
    setError("");
    setGatewayModal({ open: true, id: gw?.id || null });
  };

  const run = (fn: () => Promise<any>, onOk: () => void, okMsg: string, inModal = true) => {
    setError("");
    startTransition(async () => {
      const res = await fn();
      if (!res?.success) {
        if (inModal) setError(res?.error || "Something went wrong");
        else alert(res?.error || "Something went wrong");
        return;
      }
      onOk();
      router.refresh();
      flash(okMsg);
    });
  };

  const saveBank = () => {
    if (!bank.bankName.trim() || !bank.accountName.trim() || !bank.accountNumber.trim()) return;
    const id = bankModal.id;
    run(
      () => (id ? updateBankAccount(id, bank) : createBankAccount(bank)),
      () => setBankModal({ open: false, id: null }),
      id ? "Bank account updated." : "Bank account added."
    );
  };

  const saveGateway = () => {
    if (!gateway.providerName || !gateway.paybillNumber.trim()) return;
    const id = gatewayModal.id;
    run(
      () => (id ? updatePaymentGateway(id, gateway) : createPaymentGateway(gateway)),
      () => setGatewayModal({ open: false, id: null }),
      id ? "Gateway updated." : "Gateway added."
    );
  };

  const removeBank = (account: any) => {
    if (!confirm(`Delete ${account.bankName} (${account.accountNumber})?`)) return;
    run(() => deleteBankAccount(account.id), () => {}, "Bank account deleted.", false);
  };

  const removeGateway = (gw: any) => {
    if (!confirm(`Delete the ${gw.providerName} gateway?`)) return;
    run(() => deletePaymentGateway(gw.id), () => {}, "Gateway deleted.", false);
  };

  const providerLabel = (v: string) => PROVIDERS.find((p) => p.value === v)?.label || v;
  const inputCls =
    "w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:border-blue-500 focus:bg-white";

  return (
    <div className="p-6 md:p-8 space-y-12">
      {notice && (
        <div role="status" className="fixed top-6 right-6 z-[100] bg-slate-800 text-white px-5 py-3 rounded-2xl shadow-2xl text-sm font-bold">
          {notice}
        </div>
      )}

      <section>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-black text-slate-800">Bank Accounts</h3>
              <p className="text-sm font-medium text-slate-500">Official school bank accounts for fee deposits.</p>
            </div>
          </div>
          <button
            onClick={() => openBank(null)}
            className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-700 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Bank Account
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {bankAccounts.map((account) => (
            <div key={account.id} className={`bg-white border border-slate-200 rounded-2xl p-5 shadow-sm relative ${account.isActive ? "" : "opacity-60"}`}>
              <div className="absolute top-4 right-4 flex items-center gap-1">
                <button
                  onClick={() => openBank(account)}
                  disabled={isPending}
                  aria-label={`Edit ${account.bankName} account`}
                  className="text-slate-300 hover:text-blue-600 p-1 disabled:opacity-50"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  onClick={() => removeBank(account)}
                  disabled={isPending}
                  aria-label={`Delete ${account.bankName} account`}
                  className="text-slate-300 hover:text-red-500 p-1 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="w-12 h-12 rounded-xl bg-slate-50 flex items-center justify-center text-slate-400 mb-4">
                <Building2 className="w-6 h-6" />
              </div>
              <h4 className="text-lg font-black text-slate-800">{account.bankName}</h4>
              <p className="text-sm font-bold text-slate-500 mb-4">
                {account.accountName}
                {!account.isActive && <span className="ml-2 text-[10px] uppercase font-black text-slate-400">Inactive</span>}
              </p>
              <div className="space-y-2">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-slate-500 font-medium">Account No</span>
                  <span className="font-bold text-slate-800">{account.accountNumber}</span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-slate-500 font-medium">Branch</span>
                  <span className="font-bold text-slate-800">{account.branchName || "-"}</span>
                </div>
                <div className="flex justify-between items-center text-sm pt-2 border-t border-slate-100">
                  <span className="text-slate-500 font-medium">Currency</span>
                  <span className="font-black text-slate-800 bg-slate-100 px-2 py-0.5 rounded">{account.currency}</span>
                </div>
              </div>
            </div>
          ))}
          {bankAccounts.length === 0 && (
            <div className="col-span-full p-8 text-center text-sm text-slate-400 font-medium border-2 border-dashed border-slate-200 rounded-2xl">
              No bank accounts configured.
            </div>
          )}
        </div>
      </section>

      <hr className="border-slate-100" />

      <section>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-black text-slate-800">Mobile Money & Gateways</h3>
              <p className="text-sm font-medium text-slate-500">M-Pesa paybills and online payment providers.</p>
            </div>
          </div>
          <button
            onClick={() => openGateway(null)}
            className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-700 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Gateway
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {paymentGateways.map((gw) => (
            <div key={gw.id} className={`bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-center justify-between ${gw.isActive ? "" : "opacity-60"}`}>
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Link className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-lg font-black text-slate-800">
                    {providerLabel(gw.providerName)}
                    {!gw.isActive && <span className="ml-2 text-[10px] uppercase font-black text-slate-400">Inactive</span>}
                  </h4>
                  <p className="text-sm font-bold text-slate-500">Paybill / Account: {gw.paybillNumber}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => openGateway(gw)}
                  disabled={isPending}
                  aria-label={`Edit ${gw.providerName} gateway`}
                  className="text-slate-300 hover:text-emerald-600 p-2 disabled:opacity-50"
                >
                  <Pencil className="w-5 h-5" />
                </button>
                <button
                  onClick={() => removeGateway(gw)}
                  disabled={isPending}
                  aria-label={`Delete ${gw.providerName} gateway`}
                  className="text-slate-300 hover:text-red-500 p-2 disabled:opacity-50"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))}
          {paymentGateways.length === 0 && (
            <div className="col-span-full p-8 text-center text-sm text-slate-400 font-medium border-2 border-dashed border-slate-200 rounded-2xl">
              No payment gateways configured.
            </div>
          )}
        </div>
      </section>

      {bankModal.open && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-lg font-black text-slate-800">{bankModal.id ? "Edit Bank Account" : "Add Bank Account"}</h3>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Bank Name</label>
                <input value={bank.bankName} onChange={(e) => setBank({ ...bank, bankName: e.target.value })} placeholder="e.g. Equity Bank" className={inputCls} />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Account Name</label>
                <input value={bank.accountName} onChange={(e) => setBank({ ...bank, accountName: e.target.value })} placeholder="e.g. Zira Academy Fees" className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Account Number</label>
                  <input value={bank.accountNumber} onChange={(e) => setBank({ ...bank, accountNumber: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Branch</label>
                  <input value={bank.branchName} onChange={(e) => setBank({ ...bank, branchName: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 items-end">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Currency</label>
                  <select value={bank.currency} onChange={(e) => setBank({ ...bank, currency: e.target.value })} className={inputCls}>
                    <option value="KES">KES</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="UGX">UGX</option>
                    <option value="TZS">TZS</option>
                  </select>
                </div>
                {bankModal.id && (
                  <label className="flex items-center gap-2 text-sm font-bold text-slate-700 pb-2.5">
                    <input type="checkbox" checked={bank.isActive} onChange={(e) => setBank({ ...bank, isActive: e.target.checked })} />
                    Active
                  </label>
                )}
              </div>
              {error && <p className="text-sm font-bold text-red-600">{error}</p>}
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3 justify-end">
              <button onClick={() => setBankModal({ open: false, id: null })} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl">
                Cancel
              </button>
              <button
                onClick={saveBank}
                disabled={isPending || !bank.bankName.trim() || !bank.accountName.trim() || !bank.accountNumber.trim()}
                className="px-5 py-2.5 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm disabled:opacity-50"
              >
                {isPending ? "Saving..." : bankModal.id ? "Save Changes" : "Add Account"}
              </button>
            </div>
          </div>
        </div>
      )}

      {gatewayModal.open && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-lg font-black text-slate-800">{gatewayModal.id ? "Edit Payment Gateway" : "Add Payment Gateway"}</h3>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Provider</label>
                <select value={gateway.providerName} onChange={(e) => setGateway({ ...gateway, providerName: e.target.value })} className={inputCls}>
                  <option value="">Select Provider...</option>
                  {PROVIDERS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Paybill / Till / Account Number</label>
                <input value={gateway.paybillNumber} onChange={(e) => setGateway({ ...gateway, paybillNumber: e.target.value })} placeholder="e.g. 247247" className={inputCls} />
              </div>
              {gatewayModal.id && (
                <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
                  <input type="checkbox" checked={gateway.isActive} onChange={(e) => setGateway({ ...gateway, isActive: e.target.checked })} />
                  Active
                </label>
              )}
              {error && <p className="text-sm font-bold text-red-600">{error}</p>}
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3 justify-end">
              <button onClick={() => setGatewayModal({ open: false, id: null })} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl">
                Cancel
              </button>
              <button
                onClick={saveGateway}
                disabled={isPending || !gateway.providerName || !gateway.paybillNumber.trim()}
                className="px-5 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm disabled:opacity-50"
              >
                {isPending ? "Saving..." : gatewayModal.id ? "Save Changes" : "Add Gateway"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
