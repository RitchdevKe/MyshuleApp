"use client";

import React, { useState, useTransition } from "react";
import { Award, Plus, Trash2, Scale, CheckCircle, Loader2, Pencil, AlertCircle } from "lucide-react";
import {
  createGradingScale,
  updateGradingScale,
  deleteGradingScale,
  createGradingScaleRange,
  updateGradingScaleRange,
  deleteGradingScaleRange,
} from "@/app/actions/grading";
import { useRouter } from "next/navigation";

type ScaleTypeValue = "NUMERIC_PERCENTAGE" | "CBC_RUBRIC";

const SCALE_TYPE_LABELS: Record<ScaleTypeValue, string> = {
  NUMERIC_PERCENTAGE: "Numeric / Percentage (e.g. A–E, 8-4-4)",
  CBC_RUBRIC: "CBC Rubric (EE, ME, AE, BE)",
};

export default function GradingClient({ gradingScales: initialScales }: { gradingScales: any[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null);
  const [formError, setFormError] = useState("");

  // Scale modal
  const [scaleModal, setScaleModal] = useState<{ open: boolean; scale: any | null }>({ open: false, scale: null });
  const [scaleName, setScaleName] = useState("");
  const [scaleType, setScaleType] = useState<ScaleTypeValue>("NUMERIC_PERCENTAGE");

  // Range modal
  const [rangeModal, setRangeModal] = useState<{ open: boolean; scaleId: string | null; range: any | null }>({
    open: false,
    scaleId: null,
    range: null,
  });
  const [gradeLabel, setGradeLabel] = useState("");
  const [minScore, setMinScore] = useState<string>("");
  const [maxScore, setMaxScore] = useState<string>("");
  const [remarks, setRemarks] = useState("");

  const showToast = (msg: string, error = false) => {
    setToast({ msg, error });
    setTimeout(() => setToast(null), 3500);
  };

  const openScaleModal = (scale: any | null) => {
    setScaleName(scale?.name || "");
    setScaleType((scale?.scaleType as ScaleTypeValue) || "NUMERIC_PERCENTAGE");
    setFormError("");
    setScaleModal({ open: true, scale });
  };

  const openRangeModal = (scaleId: string, range: any | null) => {
    setGradeLabel(range?.gradeLabel || "");
    setMinScore(range ? String(range.minScore) : "");
    setMaxScore(range ? String(range.maxScore) : "");
    setRemarks(range?.defaultRemarks || "");
    setFormError("");
    setRangeModal({ open: true, scaleId, range });
  };

  const handleSaveScale = () => {
    if (!scaleName.trim()) return;
    setFormError("");
    startTransition(async () => {
      const payload = { name: scaleName, scaleType: scaleType as any };
      const res = scaleModal.scale ? await updateGradingScale(scaleModal.scale.id, payload) : await createGradingScale(payload);
      if (!res?.success) {
        setFormError((res as any)?.error || "Failed to save scale");
        return;
      }
      setScaleModal({ open: false, scale: null });
      router.refresh();
      showToast(scaleModal.scale ? "Grading scale updated!" : "Grading scale created!");
    });
  };

  const handleSaveRange = () => {
    if (!rangeModal.scaleId || !gradeLabel.trim() || minScore === "" || maxScore === "") return;
    setFormError("");
    startTransition(async () => {
      const payload = {
        gradeLabel,
        minScore: Number(minScore),
        maxScore: Number(maxScore),
        defaultRemarks: remarks || undefined,
      };
      const res = rangeModal.range
        ? await updateGradingScaleRange(rangeModal.range.id, payload)
        : await createGradingScaleRange({ ...payload, gradingScaleId: rangeModal.scaleId as string });
      if (!res?.success) {
        setFormError((res as any)?.error || "Failed to save grade");
        return;
      }
      setRangeModal({ open: false, scaleId: null, range: null });
      router.refresh();
      showToast(rangeModal.range ? "Grade updated!" : "Grade range added!");
    });
  };

  const runDelete = (fn: () => Promise<any>, successMsg: string) => {
    startTransition(async () => {
      const res = await fn();
      if (!res?.success) {
        showToast(res?.error || "Delete failed", true);
        return;
      }
      router.refresh();
      showToast(successMsg);
    });
  };

  const handleDeleteScale = (scale: any) => {
    if (!confirm(`Delete the grading scale "${scale.name}" and all its grades?`)) return;
    runDelete(() => deleteGradingScale(scale.id), "Scale deleted.");
  };

  const handleDeleteRange = (range: any) => {
    if (!confirm(`Remove grade ${range.gradeLabel}?`)) return;
    runDelete(() => deleteGradingScaleRange(range.id), "Grade removed.");
  };

  const inputCls =
    "w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:border-green-500 focus:bg-white transition-all";

  return (
    <div className="p-6 md:p-8">
      {toast && (
        <div
          role="status"
          className={`fixed top-6 right-6 z-[100] flex items-center gap-3 px-5 py-3 rounded-2xl shadow-2xl text-sm font-bold max-w-md ${
            toast.error ? "bg-red-600 text-white" : "bg-slate-800 text-white"
          }`}
        >
          {toast.error ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle className="w-4 h-4 text-green-400 shrink-0" />}
          {toast.msg}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-green-50 text-green-600 flex items-center justify-center">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-black text-slate-800">Grading Systems</h3>
            <p className="text-sm font-medium text-slate-500">Define grading rubrics and scales for different class levels.</p>
          </div>
        </div>
        <button
          onClick={() => openScaleModal(null)}
          disabled={isPending}
          className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-700 transition-colors disabled:opacity-60"
        >
          <Plus className="w-4 h-4" /> Create Scale
        </button>
      </div>

      {initialScales.length === 0 && (
        <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-slate-200">
          <div className="w-12 h-12 bg-green-50 text-green-400 rounded-full flex items-center justify-center mx-auto mb-3">
            <Scale className="w-6 h-6" />
          </div>
          <h4 className="text-slate-700 font-bold mb-1">No Grading Scales</h4>
          <p className="text-sm text-slate-500 mb-4">Create your first grading scale to get started.</p>
          <button
            onClick={() => openScaleModal(null)}
            className="inline-flex items-center gap-2 bg-green-100 text-green-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-green-200 transition-colors"
          >
            <Plus className="w-4 h-4" /> Create Scale
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {initialScales.map((scale) => (
          <div key={scale.id} className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
            <div className="p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-center gap-3">
              <div>
                <h4 className="text-lg font-black text-slate-800">{scale.name}</h4>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-500 mt-1">
                  <Scale className="w-3 h-3" /> {SCALE_TYPE_LABELS[scale.scaleType as ScaleTypeValue] || scale.scaleType}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => openRangeModal(scale.id, null)}
                  className="bg-white border border-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-50 transition-colors"
                >
                  + Add Grade
                </button>
                <button
                  onClick={() => openScaleModal(scale)}
                  disabled={isPending}
                  aria-label={`Edit scale ${scale.name}`}
                  className="text-slate-400 hover:text-green-600 p-1.5 transition-colors disabled:opacity-50"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDeleteScale(scale)}
                  disabled={isPending}
                  aria-label={`Delete scale ${scale.name}`}
                  className="text-slate-400 hover:text-red-500 p-1.5 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50/50 text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                  <th className="p-3 pl-5 border-b border-slate-100">Grade</th>
                  <th className="p-3 border-b border-slate-100">Score Range</th>
                  <th className="p-3 border-b border-slate-100">Remarks</th>
                  <th className="p-3 pr-5 border-b border-slate-100 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {scale.ranges.map((range: any) => (
                  <tr key={range.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 pl-5">
                      <span className="inline-flex items-center justify-center min-w-8 h-8 px-1 rounded-lg bg-green-50 text-green-700 font-black text-sm">
                        {range.gradeLabel}
                      </span>
                    </td>
                    <td className="p-3 text-sm font-bold text-slate-700">
                      {range.minScore} – {range.maxScore}
                    </td>
                    <td className="p-3 text-sm font-medium text-slate-500">{range.defaultRemarks || "–"}</td>
                    <td className="p-3 pr-5 text-right whitespace-nowrap">
                      <button
                        onClick={() => openRangeModal(scale.id, range)}
                        disabled={isPending}
                        aria-label={`Edit grade ${range.gradeLabel}`}
                        className="text-slate-300 hover:text-green-600 p-1 transition-colors disabled:opacity-30"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteRange(range)}
                        disabled={isPending}
                        aria-label={`Delete grade ${range.gradeLabel}`}
                        className="text-slate-300 hover:text-red-500 p-1 transition-colors disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {scale.ranges.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-sm font-medium text-slate-400">
                      No grades defined yet. Click &quot;+ Add Grade&quot; to start.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {scaleModal.open && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-lg font-black text-slate-800">{scaleModal.scale ? "Edit Grading Scale" : "Create Grading Scale"}</h3>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Scale Name</label>
                <input
                  type="text"
                  value={scaleName}
                  onChange={(e) => setScaleName(e.target.value)}
                  placeholder="e.g. Primary Standard, KCSE"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Scale Type</label>
                <select value={scaleType} onChange={(e) => setScaleType(e.target.value as ScaleTypeValue)} className={inputCls}>
                  {(Object.keys(SCALE_TYPE_LABELS) as ScaleTypeValue[]).map((t) => (
                    <option key={t} value={t}>
                      {SCALE_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              {formError && <p className="text-sm font-bold text-red-600">{formError}</p>}
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3 justify-end">
              <button
                onClick={() => setScaleModal({ open: false, scale: null })}
                className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveScale}
                disabled={isPending || !scaleName.trim()}
                className="px-5 py-2.5 text-sm font-bold text-white bg-green-600 hover:bg-green-700 rounded-xl shadow-sm disabled:opacity-50 flex items-center gap-2 transition-colors"
              >
                {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                {scaleModal.scale ? "Save Changes" : "Create Scale"}
              </button>
            </div>
          </div>
        </div>
      )}

      {rangeModal.open && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-lg font-black text-slate-800">{rangeModal.range ? "Edit Grade Range" : "Add Grade Range"}</h3>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Grade Label</label>
                <input
                  type="text"
                  value={gradeLabel}
                  onChange={(e) => setGradeLabel(e.target.value)}
                  placeholder="e.g. A, B+, Distinction, EE"
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Min Score</label>
                  <input type="number" value={minScore} onChange={(e) => setMinScore(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Max Score</label>
                  <input type="number" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Remarks (Optional)</label>
                <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Excellent!" className={inputCls} />
              </div>
              {formError && <p className="text-sm font-bold text-red-600">{formError}</p>}
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3 justify-end">
              <button
                onClick={() => setRangeModal({ open: false, scaleId: null, range: null })}
                className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveRange}
                disabled={isPending || !gradeLabel.trim() || minScore === "" || maxScore === ""}
                className="px-5 py-2.5 text-sm font-bold text-white bg-green-600 hover:bg-green-700 rounded-xl shadow-sm disabled:opacity-50 flex items-center gap-2 transition-colors"
              >
                {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                {rangeModal.range ? "Save Changes" : "Add Grade"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
