"use client";

import React, { useState } from "react";
import { ShieldAlert, CreditCard, Plus, Edit, Trash2, X, Gift } from "lucide-react";
import { createDeduction, updateDeduction, deleteDeduction } from "./actions";
import { STATUTORY, computePayslip } from "../_lib/statutory";

type Rule = { id: string; name: string; type: string; amount: number | null; percentage: number | null };

const input =
  "w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500";
const pct = (n: number) => `${+(n * 100).toFixed(2)}%`;

const STATUTORY_CARDS = [
  { name: "PAYE (KRA)", rate: `Bands 10% - 35%`, note: `On pay after NSSF, SHA and Housing Levy, less personal relief KES ${STATUTORY.personalRelief.toLocaleString()}` },
  { name: "NSSF (Tier I + II)", rate: pct(STATUTORY.nssfRate), note: `Of pay up to KES ${STATUTORY.nssfUpperLimit.toLocaleString()} (max KES ${(STATUTORY.nssfUpperLimit * STATUTORY.nssfRate).toLocaleString()}); employer matches` },
  { name: "SHA", rate: pct(STATUTORY.shaRate), note: `Of gross pay, minimum KES ${STATUTORY.shaMinimum}` },
  { name: "Housing Levy", rate: pct(STATUTORY.housingLevyRate), note: "Of gross pay; employer adds the same" },
];

export default function DeductionsClient({ initialDeductions }: { initialDeductions: Rule[] }) {
  const [rules, setRules] = useState<Rule[]>(initialDeductions);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);
  const [form, setForm] = useState({ name: "", type: "Deduction", basis: "amount", value: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [sampleBasic, setSampleBasic] = useState("50000");

  const allowances = rules.filter((r) => r.type === "Allowance");
  const deductions = rules.filter((r) => r.type !== "Allowance");
  const sample = computePayslip(Number(sampleBasic) || 0, rules);

  const openModal = (r?: Rule) => {
    setErrors({});
    setEditing(r ?? null);
    setForm(
      r
        ? { name: r.name, type: r.type === "Allowance" ? "Allowance" : "Deduction", basis: r.percentage ? "percentage" : "amount", value: String(r.percentage ?? r.amount ?? "") }
        : { name: "", type: "Deduction", basis: "amount", value: "" },
    );
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = Number(form.value);
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "Name is required.";
    if (!(v > 0)) errs.value = "Enter a value above 0.";
    else if (form.basis === "percentage" && v > 100) errs.value = "Percentage must be 100 or less.";
    if (rules.some((r) => r.id !== editing?.id && r.name.toLowerCase() === form.name.trim().toLowerCase())) errs.name = "A rule with this name already exists.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const payload = {
      name: form.name.trim(),
      type: form.type,
      amount: form.basis === "amount" ? v : null,
      percentage: form.basis === "percentage" ? v : null,
    };
    setSaving(true);
    const res = editing ? await updateDeduction(editing.id, payload) : await createDeduction(payload);
    setSaving(false);
    if (!res.success) {
      if (res.field) setErrors({ [res.field === "percentage" || res.field === "amount" ? "value" : res.field]: res.error });
      else setMessage({ ok: false, text: res.error });
      return;
    }
    if (editing) setRules((p) => p.map((r) => (r.id === editing.id ? { ...r, ...payload } : r)));
    else setRules((p) => [...p, { id: res.id!, ...payload }]);
    setMessage({ ok: true, text: `${editing ? "Updated" : "Added"} ${payload.type.toLowerCase()} "${payload.name}". It applies to new or regenerated draft payroll runs.` });
    setOpen(false);
  };

  const remove = async (r: Rule) => {
    if (!window.confirm(`Delete "${r.name}"? Payslips already generated keep their amounts.`)) return;
    setSaving(true);
    const res = await deleteDeduction(r.id);
    setSaving(false);
    if (!res.success) return setMessage({ ok: false, text: res.error });
    setRules((p) => p.filter((x) => x.id !== r.id));
    setMessage({ ok: true, text: `Deleted "${r.name}".` });
    setOpen(false);
  };

  const RuleCard = ({ r }: { r: Rule }) => {
    const isAllow = r.type === "Allowance";
    const Icon = isAllow ? Gift : CreditCard;
    return (
      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-5 flex flex-col" data-rule={r.name}>
        <div className="flex justify-between items-start mb-3">
          <div className={`p-2.5 rounded-xl ${isAllow ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}><Icon className="w-5 h-5" /></div>
          <div className="flex gap-1">
            <button aria-label={`Edit ${r.name}`} onClick={() => openModal(r)} className="p-1.5 text-slate-400 hover:text-primary-900 rounded-lg hover:bg-slate-50"><Edit className="w-4 h-4" /></button>
            <button aria-label={`Delete ${r.name}`} onClick={() => remove(r)} disabled={saving} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-50"><Trash2 className="w-4 h-4" /></button>
          </div>
        </div>
        <h4 className="font-black text-slate-800">{r.name}</h4>
        <p className="text-xs font-bold text-slate-500 mt-1">
          {r.percentage ? `${r.percentage}% of basic pay` : `KES ${(r.amount ?? 0).toLocaleString()} per month`}
        </p>
        <span className={`mt-3 self-start px-2 py-1 text-[10px] font-black uppercase tracking-wider rounded-lg ${isAllow ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{r.type}</span>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-black text-slate-800">Deductions & Allowances</h2>
          <p className="text-sm font-medium text-slate-500">Statutory deductions are calculated automatically. Add school-wide allowances and other deductions below; they apply to every staff member in a payroll run.</p>
        </div>
        <button onClick={() => openModal()} className="flex items-center gap-2 px-4 py-2.5 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm shadow-sm">
          <Plus className="w-4 h-4" /> Add Rule
        </button>
      </div>

      {message && (
        <div className={`flex justify-between items-center px-4 py-3 rounded-2xl text-sm font-bold ${message.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div>
        <h3 className="text-sm font-black text-slate-500 uppercase tracking-wider mb-3">Statutory (Kenya 2024/25, automatic)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {STATUTORY_CARDS.map((c) => (
            <div key={c.name} className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-5">
              <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 inline-flex mb-3"><ShieldAlert className="w-5 h-5" /></div>
              <h4 className="font-black text-slate-800">{c.name}</h4>
              <p className="text-lg font-black text-primary-900">{c.rate}</p>
              <p className="text-xs font-medium text-slate-500 mt-1">{c.note}</p>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-sm font-black text-slate-500 uppercase tracking-wider mb-3">Allowances ({allowances.length})</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {allowances.map((r) => <RuleCard key={r.id} r={r} />)}
          {!allowances.length && <p className="text-sm text-slate-500 col-span-full">No allowances yet (e.g. house, commuter allowance).</p>}
        </div>
      </div>

      <div>
        <h3 className="text-sm font-black text-slate-500 uppercase tracking-wider mb-3">Other Deductions ({deductions.length})</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {deductions.map((r) => <RuleCard key={r.id} r={r} />)}
          {!deductions.length && <p className="text-sm text-slate-500 col-span-full">No other deductions yet (e.g. welfare, SACCO, union dues).</p>}
        </div>
      </div>

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <h3 className="font-black text-slate-800">Payslip preview</h3>
          <span className="text-sm text-slate-500">for basic pay KES</span>
          <input type="number" min="0" value={sampleBasic} onChange={(e) => setSampleBasic(e.target.value)} className="w-32 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
          {[
            ["Gross", sample.gross], ["NSSF", sample.nssf], ["SHA", sample.sha], ["Housing Levy", sample.housingLevy], ["PAYE", sample.paye],
            ["Other deductions", sample.other], ["Total deductions", sample.totalDeductions], ["Net pay", sample.net], ["Employer NSSF", sample.employerNssf], ["Employer Housing Levy", sample.employerHousingLevy],
          ].map(([k, v]) => (
            <div key={k as string} className="bg-slate-50 rounded-xl px-3 py-2">
              <p className="text-[11px] font-bold text-slate-400">{k}</p>
              <p className="font-black text-slate-800">KES {(v as number).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            </div>
          ))}
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center">
              <h3 className="font-black text-slate-800 text-lg">{editing ? "Edit Rule" : "Add Allowance / Deduction"}</h3>
              <button onClick={() => setOpen(false)} className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={submit} noValidate className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Name</label>
                <input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} placeholder="e.g. House Allowance, Staff Welfare" />
                {errors.name && <p className="text-xs font-bold text-rose-600 mt-1">{errors.name}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Type</label>
                  <select name="type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={input}>
                    <option value="Allowance">Allowance (adds to pay)</option>
                    <option value="Deduction">Deduction (taken from pay)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Basis</label>
                  <select name="basis" value={form.basis} onChange={(e) => setForm({ ...form, basis: e.target.value })} className={input}>
                    <option value="amount">Fixed KES per month</option>
                    <option value="percentage">% of basic pay</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">{form.basis === "amount" ? "Amount (KES)" : "Percentage (%)"}</label>
                <input name="value" type="number" min="0" step="any" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} className={input} />
                {errors.value && <p className="text-xs font-bold text-rose-600 mt-1">{errors.value}</p>}
              </div>
              <div className="pt-2 flex justify-between">
                {editing ? (
                  <button type="button" onClick={() => remove(editing)} disabled={saving} className="px-4 py-2.5 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl font-bold text-sm flex items-center gap-2"><Trash2 className="w-4 h-4" /> Delete</button>
                ) : <span />}
                <div className="flex gap-3">
                  <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 text-slate-600 hover:bg-slate-50 rounded-xl font-bold text-sm">Cancel</button>
                  <button type="submit" disabled={saving} className="px-6 py-2.5 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm disabled:opacity-50">{saving ? "Saving..." : "Save Rule"}</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
