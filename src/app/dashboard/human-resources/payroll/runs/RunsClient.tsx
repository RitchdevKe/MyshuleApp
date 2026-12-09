"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Coins, Search, CheckCircle2, Clock, Trash2, Edit, X, Plus, RefreshCw, Banknote, Ban, FileText, Users } from "lucide-react";
import { createPayrollRun, updatePayrollRun, deletePayrollRun, approvePayrollRun, markPayrollPaid, cancelPayrollRun, regeneratePayslips } from "./actions";

export type RunRow = {
  id: string;
  period: string;
  date: string;
  status: string;
  employees: number;
  gross: number;
  deductions: number;
  net: number;
  journals: string[];
  addedBy: string | null;
  updatedBy: string | null;
};
type Bank = { id: string; bankName: string; accountName: string; accountNumber: string };

const kes = (n: number) => "KES " + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const input = "w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500/20";
const today = () => new Date().toISOString().slice(0, 10);
const STATUS_STYLE: Record<string, string> = {
  Draft: "bg-amber-50 text-amber-700 border-amber-200",
  Approved: "bg-blue-50 text-blue-700 border-blue-200",
  Paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Cancelled: "bg-slate-100 text-slate-500 border-slate-200",
};
const notify = () => window.dispatchEvent(new Event("payroll:changed"));

function defaultPeriod() {
  return new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

export default function RunsClient({ initialRuns, banks, activeStaff, eligibleStaff, openNew }: { initialRuns: RunRow[]; banks: Bank[]; activeStaff: number; eligibleStaff: number; openNew: boolean }) {
  const router = useRouter();
  const [runs, setRuns] = useState(initialRuns);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<{ id: string | null; period: string; date: string } | null>(openNew ? { id: null, period: defaultPeriod(), date: today() } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [payFor, setPayFor] = useState<RunRow | null>(null);
  const [payForm, setPayForm] = useState({ date: today(), bankAccountId: "" });
  const [cancelFor, setCancelFor] = useState<RunRow | null>(null);
  const [reason, setReason] = useState("");

  useEffect(() => setRuns(initialRuns), [initialRuns]);

  const patch = (id: string, p: Partial<RunRow>) => setRuns((prev) => prev.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const done = (text: string) => {
    setMessage({ ok: true, text });
    notify();
    router.refresh();
  };

  const saveRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const errs: Record<string, string> = {};
    if (!form.period.trim()) errs.period = "Period is required.";
    if (!form.date) errs.date = "Pay date is required.";
    if (runs.some((r) => r.id !== form.id && r.status !== "Cancelled" && r.period.trim().toLowerCase() === form.period.trim().toLowerCase())) errs.period = `A run for "${form.period.trim()}" already exists.`;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy("form");
    const res = form.id ? await updatePayrollRun(form.id, form) : await createPayrollRun(form);
    setBusy(null);
    if (!res.success) {
      if (res.field) setErrors({ [res.field]: res.error });
      else setErrors({ form: res.error });
      return;
    }
    if (form.id) {
      patch(form.id, { period: form.period.trim(), date: form.date });
      done(`Updated ${form.period.trim()}.`);
    } else {
      setRuns((prev) => [
        {
          id: res.id!, period: form.period.trim(), date: form.date, status: "Draft", employees: res.generated ?? 0,
          gross: res.totals?.gross ?? 0, deductions: res.totals?.deductions ?? 0, net: res.totals?.net ?? 0, journals: [], addedBy: "You", updatedBy: null,
        },
        ...prev,
      ]);
      done(`Draft run "${form.period.trim()}" created with ${res.generated} payslip(s)${res.skipped ? `; ${res.skipped} active staff skipped (no salary structure)` : ""}. Review, then approve.`);
    }
    setForm(null);
  };

  const act = async (r: RunRow, kind: "approve" | "regenerate" | "delete") => {
    if (kind === "approve" && !window.confirm(`Approve ${r.period}? This posts ${kes(r.gross)} of salaries to the ledger and locks the run.`)) return;
    if (kind === "delete" && !window.confirm(`Delete the draft run ${r.period} and its ${r.employees} payslip(s)?`)) return;
    if (kind === "regenerate" && !window.confirm(`Recalculate all payslips of ${r.period} from current salary structures and rules?`)) return;
    setBusy(r.id);
    const res = kind === "approve" ? await approvePayrollRun(r.id) : kind === "regenerate" ? await regeneratePayslips(r.id) : await deletePayrollRun(r.id);
    setBusy(null);
    if (!res.success) return setMessage({ ok: false, text: res.error });
    if (kind === "approve") {
      patch(r.id, { status: "Approved" });
      done(`${r.period} approved and posted to the ledger${res.entryNumber ? ` (${res.entryNumber})` : ""}.`);
    } else if (kind === "delete") {
      setRuns((p) => p.filter((x) => x.id !== r.id));
      done(`Deleted draft run ${r.period}.`);
    } else {
      if (res.totals) patch(r.id, { employees: res.generated ?? 0, ...res.totals });
      done(`Recalculated ${res.generated} payslip(s) for ${r.period}${res.skipped ? `; ${res.skipped} skipped (no salary structure)` : ""}.`);
    }
  };

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payFor) return;
    setBusy(payFor.id);
    const res = await markPayrollPaid(payFor.id, { date: payForm.date, bankAccountId: payForm.bankAccountId || null });
    setBusy(null);
    if (!res.success) return setErrors({ pay: res.error });
    patch(payFor.id, { status: "Paid" });
    done(`${payFor.period} marked paid (${kes(payFor.net)})${res.entryNumber ? `, posted ${res.entryNumber}` : ""}.`);
    setPayFor(null);
  };

  const cancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelFor) return;
    if (!reason.trim()) return setErrors({ reason: "Give a reason for cancelling." });
    setBusy(cancelFor.id);
    const res = await cancelPayrollRun(cancelFor.id, reason);
    setBusy(null);
    if (!res.success) return setErrors({ reason: res.error });
    patch(cancelFor.id, { status: "Cancelled" });
    done(`${cancelFor.period} cancelled; its journals were reversed.`);
    setCancelFor(null);
  };

  const filtered = runs.filter((r) => `${r.period} ${r.status}`.toLowerCase().includes(query.toLowerCase()));
  const drafts = runs.filter((r) => r.status === "Draft").length;
  const lastPaid = runs.find((r) => r.status === "Paid");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl"><Clock className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-bold text-slate-500">Draft runs awaiting approval</p>
            <p className="text-2xl font-black text-slate-800">{drafts}</p>
          </div>
        </div>
        <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-primary-50 text-primary-600 rounded-2xl"><Users className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-bold text-slate-500">Staff on payroll</p>
            <p className="text-2xl font-black text-slate-800">{eligibleStaff} <span className="text-base text-slate-400">/ {activeStaff} active</span></p>
            {eligibleStaff < activeStaff && (
              <Link href="/dashboard/human-resources/payroll/salary-structures" className="text-xs font-bold text-amber-600 hover:underline">{activeStaff - eligibleStaff} without a salary structure</Link>
            )}
          </div>
        </div>
        <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl"><CheckCircle2 className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-bold text-slate-500">Last paid run</p>
            <p className="text-2xl font-black text-slate-800">{lastPaid ? kes(lastPaid.net) : "-"}</p>
            <p className="text-xs font-bold text-slate-400">{lastPaid ? `${lastPaid.period} · ${lastPaid.employees} staff` : "No paid run yet"}</p>
          </div>
        </div>
      </div>

      {message && (
        <div className={`flex justify-between items-center px-4 py-3 rounded-2xl text-sm font-bold ${message.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white/80 border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row justify-between gap-4">
          <h2 className="text-lg font-black text-slate-800 flex items-center gap-2"><Coins className="w-5 h-5 text-slate-400" /> Payroll Runs</h2>
          <div className="flex gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search period or status..." className="pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium w-56" />
            </div>
            <button onClick={() => { setErrors({}); setForm({ id: null, period: defaultPeriod(), date: today() }); }} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm">
              <Plus className="w-4 h-4" /> New Run
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50/50 border-b border-slate-100 text-xs font-black text-slate-500 uppercase tracking-wider">
                <th className="p-4">Period</th>
                <th className="p-4">Pay date</th>
                <th className="p-4 text-right">Staff</th>
                <th className="p-4 text-right">Gross</th>
                <th className="p-4 text-right">Deductions</th>
                <th className="p-4 text-right">Net pay</th>
                <th className="p-4">Status / Journal</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/50" data-run={r.period}>
                  <td className="p-4">
                    <p className="font-bold text-slate-800">{r.period}</p>
                    {r.addedBy && <p className="text-[11px] text-slate-400">Added by {r.addedBy}{r.updatedBy && r.updatedBy !== r.addedBy ? ` · last change ${r.updatedBy}` : ""}</p>}
                  </td>
                  <td className="p-4 text-sm font-medium text-slate-600">{r.date}</td>
                  <td className="p-4 text-sm font-bold text-slate-700 text-right">{r.employees}</td>
                  <td className="p-4 text-sm font-bold text-slate-700 text-right">{kes(r.gross)}</td>
                  <td className="p-4 text-sm font-medium text-rose-600 text-right">{kes(r.deductions)}</td>
                  <td className="p-4 text-sm font-black text-slate-800 text-right">{kes(r.net)}</td>
                  <td className="p-4">
                    <span className={`inline-flex px-2.5 py-1 rounded-lg text-xs font-bold border ${STATUS_STYLE[r.status] ?? STATUS_STYLE.Cancelled}`}>{r.status}</span>
                    {r.journals.map((j) => <p key={j} className="text-[11px] text-slate-400 mt-1">{j}</p>)}
                  </td>
                  <td className="p-4">
                    <div className="flex justify-end flex-wrap gap-1">
                      {busy === r.id && <span className="text-xs font-bold text-slate-500 px-2 py-1.5">Saving...</span>}
                      <Link title="Payslips" href={`/dashboard/human-resources/payroll/payslips?run=${r.id}`} className="p-2 text-slate-400 hover:text-primary-900 hover:bg-slate-100 rounded-lg"><FileText className="w-4 h-4" /></Link>
                      {r.status === "Draft" && busy !== r.id && (
                        <>
                          <button title="Edit" aria-label="Edit run" onClick={() => { setErrors({}); setForm({ id: r.id, period: r.period, date: r.date }); }} className="p-2 text-slate-400 hover:text-primary-900 hover:bg-slate-100 rounded-lg"><Edit className="w-4 h-4" /></button>
                          <button title="Recalculate payslips" aria-label="Recalculate payslips" onClick={() => act(r, "regenerate")} className="p-2 text-slate-400 hover:text-primary-900 hover:bg-slate-100 rounded-lg"><RefreshCw className="w-4 h-4" /></button>
                          <button title="Delete draft" aria-label="Delete run" onClick={() => act(r, "delete")} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                          <button onClick={() => act(r, "approve")} className="px-3 py-1.5 bg-primary-900 text-white rounded-lg text-xs font-bold">Approve</button>
                        </>
                      )}
                      {r.status === "Approved" && busy !== r.id && (
                        <button onClick={() => { setErrors({}); setPayForm({ date: today(), bankAccountId: banks[0]?.id ?? "" }); setPayFor(r); }} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1"><Banknote className="w-3.5 h-3.5" /> Mark Paid</button>
                      )}
                      {(r.status === "Approved" || r.status === "Paid") && busy !== r.id && (
                        <button title="Cancel run (reverses journals)" aria-label="Cancel run" onClick={() => { setErrors({}); setReason(""); setCancelFor(r); }} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"><Ban className="w-4 h-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-500 font-medium">{runs.length ? "No runs match your search." : "No payroll runs yet. Click New Run to generate payslips for this month."}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {form && (
        <Modal title={form.id ? "Edit Draft Run" : "New Payroll Run"} onClose={() => setForm(null)}>
          <form onSubmit={saveRun} noValidate className="space-y-4">
            {!form.id && <p className="text-sm text-slate-500">Creates a Draft run with a payslip for each of the {eligibleStaff} active staff on a salary structure (PAYE, NSSF, SHA and Housing Levy calculated automatically).</p>}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Period</label>
              <input name="period" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} className={input} placeholder="e.g. November 2026" />
              {errors.period && <p className="text-xs font-bold text-rose-600 mt-1">{errors.period}</p>}
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Pay date</label>
              <input name="date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={input} />
              {errors.date && <p className="text-xs font-bold text-rose-600 mt-1">{errors.date}</p>}
            </div>
            {errors.form && <p className="text-sm font-bold text-rose-600">{errors.form}</p>}
            <ModalButtons busy={busy === "form"} label={form.id ? "Save Changes" : "Generate Draft Run"} onCancel={() => setForm(null)} />
          </form>
        </Modal>
      )}

      {payFor && (
        <Modal title={`Pay ${payFor.period}`} onClose={() => setPayFor(null)}>
          <form onSubmit={pay} className="space-y-4">
            <p className="text-sm text-slate-600">Records that net salaries of <b>{kes(payFor.net)}</b> for {payFor.employees} staff were paid. Posts Dr Net Salaries Payable / Cr Bank.</p>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Paid from</label>
              <select name="bankAccountId" value={payForm.bankAccountId} onChange={(e) => setPayForm({ ...payForm, bankAccountId: e.target.value })} className={input}>
                <option value="">Main Bank ledger account</option>
                {banks.map((b) => <option key={b.id} value={b.id}>{b.bankName} - {b.accountName} ({b.accountNumber})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Payment date</label>
              <input name="payDate" type="date" value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} className={input} />
            </div>
            {errors.pay && <p className="text-sm font-bold text-rose-600">{errors.pay}</p>}
            <ModalButtons busy={busy === payFor.id} label="Mark as Paid" onCancel={() => setPayFor(null)} />
          </form>
        </Modal>
      )}

      {cancelFor && (
        <Modal title={`Cancel ${cancelFor.period}`} onClose={() => setCancelFor(null)}>
          <form onSubmit={cancel} className="space-y-4">
            <p className="text-sm text-slate-600">This reverses the payroll journal{cancelFor.status === "Paid" ? " and the salary payment journal" : ""}. The run and payslips are kept as Cancelled for the record; you can then create a new run for the same period.</p>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Reason</label>
              <input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} className={input} placeholder="e.g. wrong salary structure used" />
              {errors.reason && <p className="text-xs font-bold text-rose-600 mt-1">{errors.reason}</p>}
            </div>
            <ModalButtons busy={busy === cancelFor.id} label="Cancel Run" danger onCancel={() => setCancelFor(null)} />
          </form>
        </Modal>
      )}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center">
          <h3 className="font-black text-slate-800 text-lg">{title}</h3>
          <button onClick={onClose} className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function ModalButtons({ busy, label, onCancel, danger }: { busy: boolean; label: string; onCancel: () => void; danger?: boolean }) {
  return (
    <div className="pt-2 flex justify-end gap-3">
      <button type="button" onClick={onCancel} className="px-4 py-2.5 text-slate-600 hover:bg-slate-50 rounded-xl font-bold text-sm">Close</button>
      <button type="submit" disabled={busy} className={`px-6 py-2.5 text-white rounded-xl font-bold text-sm disabled:opacity-50 ${danger ? "bg-rose-600 hover:bg-rose-700" : "bg-primary-900 hover:bg-primary-800"}`}>
        {busy ? "Saving..." : label}
      </button>
    </div>
  );
}
