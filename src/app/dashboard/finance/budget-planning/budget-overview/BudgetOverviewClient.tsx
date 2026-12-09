"use client";

import React, { useState } from "react";
import { Pencil, Trash2, Send, Plus } from "lucide-react";
import type { BudgetView } from "../_lib/budgets";
import { useRunner, Notice, Field, StatusBadge, input, fmt } from "../_lib/ui";
import { createBudget, updateBudget, deleteBudget, submitBudget } from "./actions";

export default function BudgetOverviewClient({ budgets, fyOptions }: { budgets: BudgetView[]; fyOptions: { value: string; label: string }[] }) {
  const { pending, notice, setNotice, errors, run } = useRunner();
  const fyNames = Array.from(new Set(budgets.map((b) => b.financialYear)));
  const [fyFilter, setFyFilter] = useState(fyNames[0] ?? "");
  const [form, setForm] = useState({ name: "", fy: fyOptions[0]?.value ?? "", totalAmount: "" });
  const [editId, setEditId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const shown = budgets.filter((b) => !fyFilter || b.financialYear === fyFilter);
  const approved = shown.filter((b) => ["APPROVED", "ACTIVE"].includes(b.status));
  const approvedTotal = approved.reduce((s, b) => s + b.totalAmount, 0);
  const actual = shown[0]?.actual ?? 0; // same financial year => same posted expenses
  const util = approvedTotal > 0 ? (actual / approvedTotal) * 100 : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(form.totalAmount);
    run(() => (editId ? updateBudget(editId, { name: form.name, totalAmount: total }) : createBudget({ name: form.name, fy: form.fy, totalAmount: total })), () => {
      setForm({ name: "", fy: fyOptions[0]?.value ?? "", totalAmount: "" });
      setEditId(null);
      setShowForm(false);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800">Budget Overview</h2>
          <p className="text-sm font-medium text-slate-500 mt-1">Actual spend = posted expense journal lines in the financial year.</p>
        </div>
        <div className="flex gap-2">
          {fyNames.length > 0 && (
            <select aria-label="Financial year" value={fyFilter} onChange={(e) => setFyFilter(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold">
              {fyNames.map((n) => <option key={n}>{n}</option>)}
            </select>
          )}
          <button onClick={() => { setEditId(null); setForm({ name: "", fy: fyOptions[0]?.value ?? "", totalAmount: "" }); setShowForm(!showForm); }} className="flex items-center gap-2 px-4 py-2 bg-primary-900 text-white rounded-xl text-sm font-bold"><Plus className="w-4 h-4" /> New Budget</button>
        </div>
      </div>

      <Notice notice={notice} onClose={() => setNotice(null)} />

      {showForm && (
        <form onSubmit={submit} noValidate className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end p-4 bg-slate-50 rounded-2xl border border-slate-200" data-budget-form>
          <Field id="name" title="Budget name" errors={errors}><input id="name" className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Operating Budget" /></Field>
          {!editId && (
            <Field id="fy" title="Financial year" errors={errors}>
              <select id="fy" className={input} value={form.fy} onChange={(e) => setForm({ ...form, fy: e.target.value })}>
                {fyOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
          )}
          <Field id="totalAmount" title="Total (KSh)" errors={errors}><input id="totalAmount" type="number" min="1" step="0.01" className={input} value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} /></Field>
          <button type="submit" disabled={pending} className="py-2.5 bg-primary-900 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : editId ? "Save Changes" : "Create Draft"}</button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-5 rounded-3xl bg-primary-900 text-white"><p className="text-xs font-bold uppercase text-primary-200">Approved budget</p><p className="text-2xl font-black" data-kpi="approved">KSh {fmt(approvedTotal)}</p><p className="text-xs text-primary-200">{approved.length} of {shown.length} budget(s) approved</p></div>
        <div className="p-5 rounded-3xl bg-white border border-slate-200"><p className="text-xs font-bold uppercase text-slate-500">Allocated to departments</p><p className="text-2xl font-black text-slate-800">KSh {fmt(shown.reduce((s, b) => s + b.allocated, 0))}</p></div>
        <div className="p-5 rounded-3xl bg-white border border-slate-200"><p className="text-xs font-bold uppercase text-slate-500">Actual spend (posted)</p><p className="text-2xl font-black text-slate-800" data-kpi="actual">KSh {fmt(actual)}</p></div>
        <div className="p-5 rounded-3xl bg-white border border-slate-200"><p className="text-xs font-bold uppercase text-slate-500">Utilisation of approved</p><p className="text-2xl font-black text-slate-800">{util === null ? "-" : `${util.toFixed(1)}%`}</p></div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50"><tr>{["Budget", "Year", "Total", "Allocated", "Status", "Added by", ""].map((h) => <th key={h} className="px-4 py-3 text-xs font-bold text-slate-500 uppercase">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((b) => {
              const editable = ["DRAFT", "REJECTED"].includes(b.status);
              return (
                <tr key={b.id} data-budget={b.name}>
                  <td className="px-4 py-3 font-bold text-slate-800">{b.name}</td>
                  <td className="px-4 py-3">{b.financialYear}</td>
                  <td className="px-4 py-3">{fmt(b.totalAmount)}</td>
                  <td className="px-4 py-3">{fmt(b.allocated)} <span className="text-xs text-slate-400">({b.totalAmount ? Math.round((b.allocated / b.totalAmount) * 100) : 0}%)</span></td>
                  <td className="px-4 py-3"><StatusBadge status={b.status} /></td>
                  <td className="px-4 py-3 text-xs text-slate-500">{b.createdBy ?? "-"}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {editable && (
                      <>
                        <button aria-label={`Submit ${b.name}`} title="Submit for approval" disabled={pending} onClick={() => run(() => submitBudget(b.id))} className="p-1.5 text-slate-400 hover:text-primary-900"><Send className="w-4 h-4" /></button>
                        <button aria-label={`Edit ${b.name}`} title="Edit" onClick={() => { setEditId(b.id); setForm({ name: b.name, fy: b.financialYearId, totalAmount: String(b.totalAmount) }); setShowForm(true); }} className="p-1.5 text-slate-400 hover:text-primary-900"><Pencil className="w-4 h-4" /></button>
                        <button aria-label={`Delete ${b.name}`} title="Delete" disabled={pending} onClick={() => confirm(`Delete budget "${b.name}"?`) && run(() => deleteBudget(b.id))} className="p-1.5 text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No budgets yet. Create one with &quot;New Budget&quot;.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Department-level actuals are not shown: expense journal lines are not tagged with a department, so they cannot be split honestly.</p>
    </div>
  );
}
