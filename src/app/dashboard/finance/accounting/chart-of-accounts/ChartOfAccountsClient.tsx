"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, FolderTree, X, Pencil, Trash2, Lock, Power, Wand2 } from "lucide-react";
import { addChartOfAccount, updateChartOfAccount, deleteChartOfAccount, setChartOfAccountActive, setupDefaultAccounts } from "./actions";
import type { CoaGroup, CoaRow } from "./data";

type AccountType = "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE";
const EMPTY = { accountCode: "", accountName: "", accountType: "ASSET" as AccountType, description: "" };

export default function ChartOfAccountsClient({ initialData }: { initialData: CoaGroup[] }) {
  const router = useRouter();
  const [groups, setGroups] = useState(initialData);
  useEffect(() => setGroups(initialData), [initialData]);

  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [showInactive, setShowInactive] = useState(true);
  const [modal, setModal] = useState<null | { id?: string; row?: CoaRow }>(null);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState<{ field?: string; error: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fmt = (n: number) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES" }).format(n);
  const totalAccounts = groups.reduce((s, g) => s + g.accounts.length, 0);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return groups
      .filter((g) => typeFilter === "ALL" || g.rawType === typeFilter)
      .map((g) => ({
        ...g,
        accounts: g.accounts.filter(
          (a) => (showInactive || a.isActive) && (!q || a.name.toLowerCase().includes(q) || a.code.toLowerCase().includes(q)),
        ),
      }));
  }, [groups, searchTerm, typeFilter, showInactive]);

  const openAdd = () => {
    setForm(EMPTY);
    setFormError(null);
    setModal({});
  };
  const openEdit = (row: CoaRow) => {
    setForm({ accountCode: row.code, accountName: row.name, accountType: row.type as AccountType, description: row.description ?? "" });
    setFormError(null);
    setModal({ id: row.id, row });
  };

  const patchRow = (id: string, patch: Partial<CoaRow> | null) =>
    setGroups((gs) =>
      gs.map((g) => ({
        ...g,
        accounts: patch === null ? g.accounts.filter((a) => a.id !== id) : g.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      })),
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.accountCode.trim()) return setFormError({ field: "accountCode", error: "Account code is required." });
    if (!form.accountName.trim()) return setFormError({ field: "accountName", error: "Account name is required." });
    setSaving(true);
    try {
      const res = modal?.id ? await updateChartOfAccount(modal.id, form) : await addChartOfAccount(form);
      if (!res.success) {
        setFormError({ field: res.field, error: res.error });
        return;
      }
      if (modal?.id) {
        const id = modal.id;
        const moved = modal.row && modal.row.type !== form.accountType;
        if (moved) router.refresh();
        else patchRow(id, { code: form.accountCode.trim(), name: form.accountName.trim(), description: form.description.trim() || null });
        setNotice({ ok: true, text: `Account ${form.accountCode.trim()} updated.` });
      } else {
        const row: CoaRow = {
          id: res.id!, code: form.accountCode.trim(), name: form.accountName.trim(), type: form.accountType,
          description: form.description.trim() || null, systemKey: null, isActive: true, balance: 0, lineCount: 0, addedBy: "You",
        };
        setGroups((gs) => gs.map((g) => (g.rawType === form.accountType ? { ...g, accounts: [...g.accounts, row].sort((a, b) => a.code.localeCompare(b.code)) } : g)));
        setNotice({ ok: true, text: `Account ${row.code} ${row.name} added.` });
      }
      setModal(null);
    } catch {
      setFormError({ error: "Something went wrong. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row: CoaRow) => {
    if (!window.confirm(`Delete account ${row.code} ${row.name}?`)) return;
    setBusyId(row.id);
    const res = await deleteChartOfAccount(row.id);
    setBusyId(null);
    if (res.success) {
      patchRow(row.id, null);
      setNotice({ ok: true, text: `Account ${row.code} deleted.` });
    } else setNotice({ ok: false, text: res.error });
  };

  const handleToggle = async (row: CoaRow) => {
    setBusyId(row.id);
    const res = await setChartOfAccountActive(row.id, !row.isActive);
    setBusyId(null);
    if (res.success) {
      patchRow(row.id, { isActive: !row.isActive });
      setNotice({ ok: true, text: `Account ${row.code} ${row.isActive ? "deactivated" : "reactivated"}.` });
    } else setNotice({ ok: false, text: res.error });
  };

  const handleSetup = async () => {
    setBusyId("setup");
    const res = await setupDefaultAccounts();
    setBusyId(null);
    if (res.success) {
      setNotice({ ok: true, text: "Default system accounts are in place." });
      router.refresh();
    } else setNotice({ ok: false, text: res.error });
  };

  const inputCls = (field: string) =>
    `w-full px-4 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900 ${formError?.field === field ? "border-rose-400" : "border-slate-200"}`;

  return (
    <div className="bg-white/80 backdrop-blur-lg rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col min-h-[400px]">
      <div className="p-5 border-b border-slate-100/80 flex flex-col lg:flex-row justify-between gap-4 bg-slate-50/50">
        <div className="relative w-full lg:w-96">
          <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search accounts by name or code..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 bg-white border border-slate-200/80 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900 font-medium shadow-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-2.5 bg-white border border-slate-200/80 text-slate-600 rounded-xl font-bold text-sm shadow-sm">
            <option value="ALL">All types</option>
            <option value="ASSET">Assets</option>
            <option value="LIABILITY">Liabilities</option>
            <option value="EQUITY">Equity</option>
            <option value="REVENUE">Revenue</option>
            <option value="EXPENSE">Expenses</option>
          </select>
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 px-2">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive
          </label>
          <button onClick={handleSetup} disabled={busyId === "setup"} className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200/80 text-slate-700 rounded-xl font-bold text-sm hover:bg-slate-50 shadow-sm disabled:opacity-50">
            <Wand2 className="w-4 h-4" /> {busyId === "setup" ? "Setting up..." : "Set up default accounts"}
          </button>
          <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2.5 bg-primary-900 text-white rounded-xl font-bold text-sm hover:bg-primary-800 shadow-sm">
            <Plus className="w-4 h-4" /> Add Account
          </button>
        </div>
      </div>

      {notice && (
        <div className={`mx-6 mt-4 px-4 py-3 rounded-xl text-sm font-semibold flex justify-between ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="p-6">
        {totalAccounts === 0 ? (
          <div className="text-center py-12 text-slate-500">
            <p className="font-bold text-slate-700">No accounts yet.</p>
            <p className="text-sm mt-1">Click "Set up default accounts" to create Cash, Bank, Fees Receivable, Fee Income and the other system accounts, or add your own.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {filtered.map((group) => (
              <div key={group.rawType} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-100">
                  <h3 className="font-black text-slate-800 text-lg flex items-center gap-2">
                    <FolderTree className="w-5 h-5 text-primary-900" />
                    {group.type}
                  </h3>
                  <span className="font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-lg">{fmt(group.balance)}</span>
                </div>
                <div className="space-y-1">
                  {group.accounts.length === 0 ? (
                    <div className="text-center text-sm text-slate-400 py-2">No accounts found</div>
                  ) : (
                    group.accounts.map((acc) => (
                      <div key={acc.id} className={`flex justify-between items-center p-3 hover:bg-slate-50 rounded-xl group ${acc.isActive ? "" : "opacity-60"}`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-black text-xs text-slate-400 w-12 shrink-0">{acc.code}</span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-700 flex items-center gap-2 flex-wrap">
                              {acc.name}
                              {acc.systemKey && (
                                <span title="System account used by automatic postings" className="inline-flex items-center gap-1 text-[10px] font-black uppercase bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">
                                  <Lock className="w-3 h-3" /> System
                                </span>
                              )}
                              {!acc.isActive && <span className="text-[10px] font-black uppercase bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded">Inactive</span>}
                            </div>
                            <div className="text-xs text-slate-400">
                              {acc.lineCount} line{acc.lineCount === 1 ? "" : "s"}
                              {acc.addedBy ? ` · Added by ${acc.addedBy}` : ""}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-semibold text-sm text-slate-600 mr-2">{fmt(acc.balance)}</span>
                          <button onClick={() => openEdit(acc)} title="Edit" className="p-1.5 text-slate-400 hover:text-primary-900"><Pencil className="w-4 h-4" /></button>
                          {!acc.systemKey && (
                            <button onClick={() => handleToggle(acc)} disabled={busyId === acc.id} title={acc.isActive ? "Deactivate" : "Reactivate"} className="p-1.5 text-slate-400 hover:text-amber-600 disabled:opacity-40"><Power className="w-4 h-4" /></button>
                          )}
                          {!acc.systemKey && acc.lineCount === 0 && (
                            <button onClick={() => handleDelete(acc)} disabled={busyId === acc.id} title="Delete" className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-40"><Trash2 className="w-4 h-4" /></button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800">{modal.id ? "Edit Account" : "Add New Account"}</h2>
              <button onClick={() => setModal(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4" noValidate>
              {formError && !formError.field && <div className="p-3 bg-rose-50 text-rose-700 rounded-xl text-sm font-medium">{formError.error}</div>}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Account Code</label>
                <input name="accountCode" value={form.accountCode} onChange={(e) => setForm({ ...form, accountCode: e.target.value })} className={inputCls("accountCode")} placeholder="e.g. 1001" />
                {formError?.field === "accountCode" && <p className="text-xs text-rose-600 mt-1">{formError.error}</p>}
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Account Name</label>
                <input name="accountName" value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} className={inputCls("accountName")} placeholder="e.g. Main Bank Account" />
                {formError?.field === "accountName" && <p className="text-xs text-rose-600 mt-1">{formError.error}</p>}
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Account Type</label>
                <select
                  name="accountType"
                  value={form.accountType}
                  disabled={!!modal.row && (!!modal.row.systemKey || modal.row.lineCount > 0)}
                  onChange={(e) => setForm({ ...form, accountType: e.target.value as AccountType })}
                  className={inputCls("accountType") + " disabled:bg-slate-50"}
                >
                  <option value="ASSET">Asset</option>
                  <option value="LIABILITY">Liability</option>
                  <option value="EQUITY">Equity</option>
                  <option value="REVENUE">Revenue</option>
                  <option value="EXPENSE">Expense</option>
                </select>
                {modal.row && (modal.row.systemKey || modal.row.lineCount > 0) && (
                  <p className="text-xs text-slate-500 mt-1">The type is locked because this {modal.row.systemKey ? "is a system account" : "account has journal lines"}.</p>
                )}
                {formError?.field === "accountType" && <p className="text-xs text-rose-600 mt-1">{formError.error}</p>}
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Description (Optional)</label>
                <textarea name="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls("description")} rows={3} />
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setModal(null)} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">
                  {saving ? "Saving..." : modal.id ? "Save Changes" : "Save Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
