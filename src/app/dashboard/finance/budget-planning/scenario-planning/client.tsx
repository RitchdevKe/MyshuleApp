"use client";

import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import type { BudgetView } from "../_lib/budgets";
import { useRunner, Notice, Field, input, fmt } from "../_lib/ui";
import { saveScenarioAction, deleteScenarioAction } from "./actions";

export default function ScenarioClient({ budgets }: { budgets: BudgetView[] }) {
  const { pending, notice, setNotice, errors, run } = useRunner();
  const [budgetId, setBudgetId] = useState(budgets[0]?.id ?? "");
  const [form, setForm] = useState({ name: "", description: "", adjustmentPct: "0" });
  const b = budgets.find((x) => x.id === budgetId) ?? null;

  if (!budgets.length) return <div className="py-12 text-center text-slate-500">No budgets yet. Create one under Budget Overview, then model scenarios here.</div>;
  const pct = Number(form.adjustmentPct) || 0;
  const preview = b ? b.totalAmount * (1 + pct / 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800">Scenario Planning</h2>
          <p className="text-sm font-medium text-slate-500 mt-1">Model what-if changes to a budget and compare them with actual posted spend.</p>
        </div>
        <select aria-label="Budget" value={budgetId} onChange={(e) => setBudgetId(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold">
          {budgets.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.financialYear})</option>)}
        </select>
      </div>

      <Notice notice={notice} onClose={() => setNotice(null)} />

      {b && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-3xl bg-slate-50 border border-slate-200"><p className="text-xs font-bold uppercase text-slate-500">Base budget</p><p className="text-2xl font-black">KSh {fmt(b.totalAmount)}</p></div>
            <div className="p-5 rounded-3xl bg-slate-50 border border-slate-200"><p className="text-xs font-bold uppercase text-slate-500">Actual spend (posted, {b.financialYear})</p><p className="text-2xl font-black">KSh {fmt(b.actual)}</p></div>
            <div className="p-5 rounded-3xl bg-primary-900 text-white"><p className="text-xs font-bold uppercase text-primary-200">This scenario</p><p className="text-2xl font-black" data-preview>KSh {fmt(preview)}</p></div>
          </div>

          <form noValidate onSubmit={(e) => { e.preventDefault(); run(() => saveScenarioAction({ budgetId: b.id, name: form.name, description: form.description, adjustmentPct: Number(form.adjustmentPct) }), () => setForm({ name: "", description: "", adjustmentPct: "0" })); }} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <Field id="name" title="Scenario name" errors={errors}><input id="name" className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. 10% enrolment drop" /></Field>
            <Field id="adjustmentPct" title="Change (%)" errors={errors}><input id="adjustmentPct" type="number" step="0.1" className={input} value={form.adjustmentPct} onChange={(e) => setForm({ ...form, adjustmentPct: e.target.value })} /></Field>
            <Field id="description" title="Notes" errors={errors}><input id="description" className={input} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <button type="submit" disabled={pending} className="py-2.5 bg-primary-900 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Save Scenario"}</button>
          </form>

          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50"><tr>{["Scenario", "Details", "Amount", "vs base", "Headroom vs actual", "By", ""].map((h) => <th key={h} className="px-4 py-3 text-xs font-bold text-slate-500 uppercase">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {b.scenarios.map((s) => (
                  <tr key={s.id} data-scenario={s.name}>
                    <td className="px-4 py-3 font-bold">{s.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{s.description}</td>
                    <td className="px-4 py-3">{fmt(s.adjustedAmount)}</td>
                    <td className={`px-4 py-3 font-bold ${s.adjustedAmount >= b.totalAmount ? "text-emerald-700" : "text-rose-700"}`}>{s.adjustedAmount - b.totalAmount >= 0 ? "+" : ""}{fmt(s.adjustedAmount - b.totalAmount)}</td>
                    <td className="px-4 py-3">{fmt(s.adjustedAmount - b.actual)}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{s.createdBy ?? "-"}</td>
                    <td className="px-4 py-3 text-right"><button aria-label={`Delete ${s.name}`} disabled={pending} onClick={() => confirm(`Delete scenario "${s.name}"?`) && run(() => deleteScenarioAction(s.id))} className="p-1.5 text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                ))}
                {b.scenarios.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No scenarios saved for this budget.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
