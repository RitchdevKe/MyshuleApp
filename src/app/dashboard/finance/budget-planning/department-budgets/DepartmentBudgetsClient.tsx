"use client";

import React, { useState } from "react";
import { Trash2, Pencil } from "lucide-react";
import type { BudgetView } from "../_lib/budgets";
import { useRunner, Notice, Field, StatusBadge, input, fmt } from "../_lib/ui";
import { setAllocation, deleteAllocation } from "./actions";

const label = (d: string) => d.charAt(0) + d.slice(1).toLowerCase();

export default function DepartmentBudgetsClient({ budgets, departments }: { budgets: BudgetView[]; departments: string[] }) {
  const { pending, notice, setNotice, errors, run } = useRunner();
  const [budgetId, setBudgetId] = useState(budgets[0]?.id ?? "");
  const [form, setForm] = useState({ departmentName: departments[0], amount: "" });
  const b = budgets.find((x) => x.id === budgetId) ?? null;
  const editable = !!b && ["DRAFT", "REJECTED"].includes(b.status);

  if (!budgets.length) return <div className="py-12 text-center text-slate-500">No budgets yet. Create one under Budget Overview first.</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800">Department Budgets</h2>
          <p className="text-sm font-medium text-slate-500 mt-1">Split a budget across departments. Allocations lock once the budget is submitted.</p>
        </div>
        <select aria-label="Budget" value={budgetId} onChange={(e) => setBudgetId(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold">
          {budgets.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.financialYear})</option>)}
        </select>
      </div>

      <Notice notice={notice} onClose={() => setNotice(null)} />

      {b && (
        <>
          <div className="flex flex-wrap items-center gap-4 text-sm font-bold text-slate-600">
            <StatusBadge status={b.status} />
            <span>Total KSh {fmt(b.totalAmount)}</span>
            <span>Allocated KSh {fmt(b.allocated)}</span>
            <span data-unallocated>Unallocated KSh {fmt(b.totalAmount - b.allocated)}</span>
          </div>

          {editable && (
            <form noValidate onSubmit={(e) => { e.preventDefault(); run(() => setAllocation({ budgetId: b.id, departmentName: form.departmentName, amount: Number(form.amount) }), () => setForm({ ...form, amount: "" })); }} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end p-4 bg-slate-50 rounded-2xl border border-slate-200">
              <Field id="departmentName" title="Department" errors={errors}>
                <select id="departmentName" className={input} value={form.departmentName} onChange={(e) => setForm({ ...form, departmentName: e.target.value })}>
                  {departments.map((d) => <option key={d} value={d}>{label(d)}</option>)}
                </select>
              </Field>
              <Field id="amount" title="Allocation (KSh)" errors={errors}><input id="amount" type="number" min="1" step="0.01" className={input} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
              <button type="submit" disabled={pending} className="py-2.5 bg-primary-900 text-white rounded-xl font-bold disabled:opacity-60">{pending ? "Saving..." : "Set Allocation"}</button>
            </form>
          )}

          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50"><tr>{["Department", "Allocated", "Share", "Actual", "Added by", ""].map((h) => <th key={h} className="px-4 py-3 text-xs font-bold text-slate-500 uppercase">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {b.departments.map((d) => (
                  <tr key={d.id} data-dept={d.departmentName}>
                    <td className="px-4 py-3 font-bold">{label(d.departmentName)}</td>
                    <td className="px-4 py-3" data-alloc>{fmt(d.allocatedAmount)}</td>
                    <td className="px-4 py-3">{b.totalAmount ? ((d.allocatedAmount / b.totalAmount) * 100).toFixed(1) : 0}%</td>
                    <td className="px-4 py-3 text-xs text-slate-400" title="Expense journal lines carry no department tag">Not tracked</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{d.createdBy ?? "-"}</td>
                    <td className="px-4 py-3 text-right">
                      {editable && (
                        <>
                          <button aria-label={`Edit ${d.departmentName}`} onClick={() => setForm({ departmentName: d.departmentName, amount: String(d.allocatedAmount) })} className="p-1.5 text-slate-400 hover:text-primary-900"><Pencil className="w-4 h-4" /></button>
                          <button aria-label={`Remove ${d.departmentName}`} disabled={pending} onClick={() => confirm(`Remove the ${label(d.departmentName)} allocation?`) && run(() => deleteAllocation(d.id))} className="p-1.5 text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {b.departments.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No departments allocated yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">Actual spend per department needs expense lines tagged with a department or an account-to-department mapping, which the system does not have yet. Budget-level actuals are on Budget Overview.</p>
        </>
      )}
    </div>
  );
}
