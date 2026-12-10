"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Calculator, Check, X, CheckCircle2 } from "lucide-react";
import { previewBillingRun, startBillingRun } from "./actions";

type Run = { ref: string; date: string; target: string; structure: string; count: number; cancelled: number; amount: number };
type Term = { id: string; name: string; isActiveTerm: boolean; academicYearId: string; academicYear: { name: string } };
type FeeStructure = { id: string; name: string; totalAmount: number; academicYearId: string; class: { name: string }; academicYear: { name: string } };
type Preview = {
  enrolled: number; alreadyBilled: number; toBill: number; perStudent: number; total: number;
  boarders?: number; boardingTotal?: number; transportStudents?: number; transportTotal?: number;
};

const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function BillingRunsClient({ billingRuns, terms, feeStructures }: { billingRuns: Run[]; terms: Term[]; feeStructures: FeeStructure[] }) {
  const router = useRouter();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [termId, setTermId] = useState("");
  const [feeStructureId, setFeeStructureId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const term = terms.find((t) => t.id === termId);
  const structures = term ? feeStructures.filter((f) => f.academicYearId === term.academicYearId) : feeStructures;

  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    if (!termId || !feeStructureId) return;
    let alive = true;
    previewBillingRun(termId, feeStructureId).then((res) => {
      if (!alive) return;
      if (res.success) setPreview(res as unknown as Preview);
      else setPreviewError(res.error ?? "Could not preview.");
    });
    return () => {
      alive = false;
    };
  }, [termId, feeStructureId]);

  const open = () => {
    const active = terms.find((t) => t.isActiveTerm);
    setTermId(active?.id ?? "");
    setFeeStructureId("");
    const d = new Date(Date.now() + 30 * 86400000);
    setDueDate(d.toISOString().slice(0, 10));
    setError(null);
    setIsModalOpen(true);
  };

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!termId) return setError("Select an academic term.");
    if (!feeStructureId) return setError("Select a fee structure.");
    if (!dueDate) return setError("Select a due date.");
    setLoading(true);
    const res = await startBillingRun({ termId, feeStructureId, dueDate });
    setLoading(false);
    if (!res.success) return setError(res.error ?? "The billing run failed.");
    setNotice(res.message ?? "Billing run complete.");
    setIsModalOpen(false);
    router.refresh();
  }

  return (
    <div className="space-y-6 relative">
      <div className="bg-gradient-to-r from-primary-50 to-primary-100/50 p-6 rounded-3xl border border-primary-200/50 shadow-sm flex flex-col md:flex-row justify-between items-center gap-4">
        <div>
          <h2 className="text-lg font-black text-primary-900">Run Batch Billing</h2>
          <p className="text-sm text-primary-700 font-medium mt-1">
            Generate one invoice per active student in a class for a term, from its fee structure. Students already billed are skipped.
          </p>
        </div>
        <button onClick={open} className="flex items-center gap-2 px-5 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-bold text-sm shadow-md whitespace-nowrap">
          <Calculator className="w-5 h-5" />
          Start Billing Run
        </button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-semibold border border-emerald-100" role="status">
          <CheckCircle2 className="w-4 h-4" /> {notice}
        </div>
      )}

      <div className="bg-white/80 backdrop-blur-lg rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-500 font-black">
              <th className="p-4 pl-6">Run Reference</th>
              <th className="p-4">Date</th>
              <th className="p-4">Term</th>
              <th className="p-4">Fee Structure</th>
              <th className="p-4 text-right">Invoices</th>
              <th className="p-4 text-right">Total Amount</th>
              <th className="p-4 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="text-sm font-medium text-slate-700 divide-y divide-slate-100/80">
            {billingRuns.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-500">No billing runs yet. Click &quot;Start Billing Run&quot; to bill a class.</td>
              </tr>
            ) : (
              billingRuns.map((run) => (
                <tr key={run.ref} className="hover:bg-slate-50/50 transition-colors">
                  <td className="p-4 pl-6 font-bold text-primary-900">{run.ref}</td>
                  <td className="p-4 text-slate-600 font-semibold">{new Date(run.date).toLocaleDateString("en-GB", { year: "numeric", month: "short", day: "numeric" })}</td>
                  <td className="p-4 text-slate-800 font-bold">{run.target}</td>
                  <td className="p-4 text-slate-600">{run.structure}</td>
                  <td className="p-4 text-right text-slate-600 font-bold">
                    {run.count}
                    {run.cancelled ? <span className="text-xs text-slate-400"> (+{run.cancelled} cancelled)</span> : null}
                  </td>
                  <td className="p-4 text-right font-black text-slate-800">KSh {money(run.amount)}</td>
                  <td className="p-4 text-center">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-600 border border-emerald-200">
                      <Check className="w-3 h-3" /> Posted
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="text-xl font-bold text-slate-900">Start Billing Run</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600" aria-label="Close">
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="p-6 flex flex-col gap-4">
              {error && <div className="p-3 bg-red-50 text-red-600 rounded-lg text-sm font-medium" role="alert">{error}</div>}

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-bold text-slate-700" htmlFor="termId">Academic Term</label>
                <select name="termId" id="termId" value={termId} onChange={(e) => { setTermId(e.target.value); setFeeStructureId(""); }}
                  className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700">
                  <option value="">Select a term...</option>
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} ({t.academicYear.name}){t.isActiveTerm ? " - current" : ""}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-bold text-slate-700" htmlFor="feeStructureId">Fee Structure / Class</label>
                <select name="feeStructureId" id="feeStructureId" value={feeStructureId} onChange={(e) => setFeeStructureId(e.target.value)}
                  className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700">
                  <option value="">{term && structures.length === 0 ? "No fee structures for this academic year" : "Select a fee structure..."}</option>
                  {structures.map((fs) => (
                    <option key={fs.id} value={fs.id}>{fs.name} - {fs.class.name} (KSh {fs.totalAmount.toLocaleString()})</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-bold text-slate-700" htmlFor="dueDate">Due Date</label>
                <input type="date" id="dueDate" name="dueDate" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
                  className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-700" />
              </div>

              {previewError && <div className="p-3 bg-amber-50 text-amber-700 rounded-lg text-sm font-medium" data-testid="br-preview-error">{previewError}</div>}
              {preview && (
                <div className="p-3 bg-slate-50 rounded-lg text-sm text-slate-700 border border-slate-200" data-testid="br-preview">
                  {preview.enrolled} active student(s) enrolled · {preview.alreadyBilled} already billed ·{" "}
                  <b>{preview.toBill} to bill</b> × KSh {money(preview.perStudent)}
                  {preview.boarders ? <> + boarding for {preview.boarders} (KSh {money(preview.boardingTotal ?? 0)})</> : null}
                  {preview.transportStudents ? <> + transport for {preview.transportStudents} (KSh {money(preview.transportTotal ?? 0)})</> : null}
                  {" "}= <b>KSh {money(preview.total)}</b>
                </div>
              )}

              <div className="mt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl">Cancel</button>
                <button type="submit" disabled={loading || (preview !== null && preview.toBill === 0)}
                  className="px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
                  {loading ? "Saving..." : preview ? `Bill ${preview.toBill} student(s)` : "Start Run"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
