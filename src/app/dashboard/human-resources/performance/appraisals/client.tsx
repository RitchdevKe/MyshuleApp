"use client";

import React, { useState, useEffect } from "react";
import { LineChart, Search, CheckCircle2, AlertCircle, Clock, Star, Plus, Edit, Trash2, X, Send, Undo2 } from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { saveAppraisal, setAppraisalStatus, deleteAppraisal } from "./actions";
import {
  APPRAISAL_CYCLES,
  SCORE_MIN,
  SCORE_MAX,
  PERFORMANCE_CHANGED_EVENT,
  type AppraisalRow,
  type AppraisalStatus,
  type StaffOption,
} from "../_lib/shared";

interface AppraisalsClientProps {
  initialAppraisals: AppraisalRow[];
  staffMembers: StaffOption[];
}

const notifyChanged = () => window.dispatchEvent(new Event(PERFORMANCE_CHANGED_EVENT));

export function AppraisalsClient({ initialAppraisals, staffMembers }: AppraisalsClientProps) {
  const [appraisals, setAppraisals] = useState<AppraisalRow[]>(initialAppraisals);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppraisalRow | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Statuses");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);

  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    setAppraisals(initialAppraisals);
  }, [initialAppraisals]);

  const openNew = () => {
    setEditing(null);
    setFormError("");
    setIsModalOpen(true);
  };

  useEffect(() => {
    window.addEventListener("open_new_appraisal_modal", openNew);
    if (searchParams.get("add") === "true") {
      openNew();
      router.replace("/dashboard/human-resources/performance/appraisals");
    }
    return () => window.removeEventListener("open_new_appraisal_modal", openNew);
  }, [searchParams, router]);

  const show = (ok: boolean, text: string) => {
    setFlash({ ok, text });
    window.setTimeout(() => setFlash(null), 6000);
  };

  const handleDelete = async (app: AppraisalRow) => {
    if (!confirm(`Delete the ${app.period} appraisal for ${app.employee}? This cannot be undone.`)) return;
    setBusyId(app.id);
    const result = await deleteAppraisal(app.id);
    setBusyId(null);
    if (result.ok) {
      setAppraisals((prev) => prev.filter((a) => a.id !== app.id));
      show(true, result.message ?? "Appraisal deleted.");
      notifyChanged();
    } else show(false, result.error);
  };

  const handleStatus = async (app: AppraisalRow, to: AppraisalStatus) => {
    setBusyId(app.id);
    const result = await setAppraisalStatus(app.id, to);
    setBusyId(null);
    if (result.ok && result.row) {
      const row = result.row;
      setAppraisals((prev) => prev.map((a) => (a.id === row.id ? row : a)));
      show(true, result.message ?? "Status updated.");
      notifyChanged();
    } else if (!result.ok) show(false, result.error);
  };

  const handleEdit = (appraisal: AppraisalRow) => {
    setEditing(appraisal);
    setFormError("");
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const scoreVal = String(fd.get("score") ?? "").trim();
    const score = scoreVal ? Number(scoreVal) : null;
    if (score !== null && (!Number.isFinite(score) || score < SCORE_MIN || score > SCORE_MAX)) {
      setFormError(`Score must be between ${SCORE_MIN.toFixed(1)} and ${SCORE_MAX.toFixed(1)}.`);
      return;
    }
    const staffId = String(fd.get("staffId") ?? "");
    const reviewerId = String(fd.get("reviewerId") ?? "");
    if (staffId && staffId === reviewerId) {
      setFormError("An employee cannot review their own appraisal. Choose a different reviewer.");
      return;
    }
    setFormError("");
    setSaving(true);
    const result = await saveAppraisal({
      id: editing?.id,
      staffId,
      reviewerId,
      cycle: String(fd.get("cycle") ?? ""),
      year: Number(fd.get("year")),
      score,
      notes: String(fd.get("notes") ?? ""),
    });
    setSaving(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    const row = result.row;
    if (row) {
      setAppraisals((prev) => (editing ? prev.map((a) => (a.id === row.id ? row : a)) : [row, ...prev]));
    }
    setIsModalOpen(false);
    setEditing(null);
    show(true, result.message ?? "Saved.");
    notifyChanged();
  };

  const q = searchQuery.toLowerCase();
  const filteredAppraisals = appraisals.filter((app) => {
    const matchesSearch =
      app.employee.toLowerCase().includes(q) ||
      app.reviewer.toLowerCase().includes(q) ||
      app.role.toLowerCase().includes(q) ||
      app.period.toLowerCase().includes(q);
    const matchesStatus = statusFilter === "All Statuses" || app.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalAppraisals = appraisals.length;
  const completedAppraisals = appraisals.filter((a) => a.status === "Completed").length;
  const completionRate = totalAppraisals > 0 ? Math.round((completedAppraisals / totalAppraisals) * 100) : 0;
  const scored = appraisals.filter((a) => a.score !== null);
  const averageScore = scored.length > 0 ? (scored.reduce((acc, a) => acc + (a.score || 0), 0) / scored.length).toFixed(1) : "--";
  const pendingReviews = appraisals.filter((a) => a.status === "Submitted").length;
  const currentCycle = appraisals[0]?.period ?? "No appraisals yet";
  const thisYear = new Date().getFullYear();

  return (
    <div className="space-y-6">
      {flash && (
        <div className={`px-4 py-3 rounded-xl text-sm font-bold ${flash.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`} role="status">
          {flash.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6">
        <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-6 shadow-sm flex flex-col justify-center">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Latest Cycle</p>
          <p className="text-2xl font-black text-slate-800">{currentCycle}</p>
        </div>
        <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl"><LineChart className="w-6 h-6" /></div>
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Completion Rate</p>
            <p className="text-2xl font-black text-slate-800">{completionRate}%</p>
          </div>
        </div>
        <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl"><Star className="w-6 h-6" /></div>
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Average Score</p>
            <p className="text-2xl font-black text-slate-800">{averageScore} <span className="text-sm font-bold text-slate-400">/ 5.0</span></p>
          </div>
        </div>
        <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Actions</p>
            <p className="text-sm font-bold text-amber-600">{pendingReviews} Awaiting Review</p>
          </div>
          <button onClick={openNew} className="p-3 bg-primary-900 hover:bg-primary-800 text-white rounded-xl transition-colors shadow-sm shadow-primary-900/20" title="Start New Appraisal">
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search appraisals..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-900 cursor-pointer"
            >
              <option value="All Statuses">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Submitted">Submitted</option>
              <option value="Completed">Completed</option>
            </select>
            <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm">
              <Plus className="w-4 h-4" />
              New Appraisal
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Employee</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Period</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Reviewer</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Score</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Overall Rating</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAppraisals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 text-sm">
                    {appraisals.length === 0 ? "No appraisals yet. Start one with New Appraisal." : "No appraisals match your search."}
                  </td>
                </tr>
              ) : (
                filteredAppraisals.map((app) => {
                  const busy = busyId === app.id;
                  return (
                    <tr key={app.id} className="hover:bg-slate-50/50 transition-colors" data-appraisal={app.id}>
                      <td className="py-4 px-6">
                        <p className="font-bold text-slate-800 text-sm">{app.employee}</p>
                        <p className="text-xs text-slate-500 font-medium">{app.role}</p>
                      </td>
                      <td className="py-4 px-6">
                        <p className="text-sm font-bold text-slate-700">{app.period}</p>
                        <p className="text-[11px] text-slate-400">{app.date}{app.addedBy ? ` · by ${app.addedBy}` : ""}</p>
                      </td>
                      <td className="py-4 px-6"><span className="text-sm font-bold text-slate-600">{app.reviewer}</span></td>
                      <td className="py-4 px-6">
                        <span className="text-sm font-black text-slate-800">{app.score !== null ? `${app.score.toFixed(1)}/5.0` : "--"}</span>
                      </td>
                      <td className="py-4 px-6">
                        <span className={`text-sm font-bold ${
                          app.rating === "Outstanding" || app.rating === "Exceeds Expectations" ? "text-emerald-600" :
                          app.rating === "Meets Expectations" ? "text-blue-600" :
                          app.rating === "Needs Improvement" ? "text-amber-600" : "text-slate-400"
                        }`}>{app.rating}</span>
                      </td>
                      <td className="py-4 px-6">
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg ${
                          app.status === "Completed" ? "bg-emerald-50 text-emerald-600" :
                          app.status === "Submitted" ? "bg-amber-50 text-amber-600" : "bg-slate-100 text-slate-600"
                        }`}>
                          {app.status === "Completed" && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {app.status === "Submitted" && <AlertCircle className="w-3.5 h-3.5" />}
                          {app.status === "Draft" && <Clock className="w-3.5 h-3.5" />}
                          {app.status}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right">
                        <div className="flex justify-end gap-2 items-center">
                          {busy && <span className="text-xs font-bold text-slate-400">Saving...</span>}
                          {app.status === "Draft" && (
                            <button disabled={busy} onClick={() => handleStatus(app, "Submitted")} className="flex items-center gap-1 text-xs font-bold text-white bg-primary-900 hover:bg-primary-800 disabled:opacity-50 px-3 py-1.5 rounded-lg" title="Submit for review">
                              <Send className="w-3.5 h-3.5" /> Submit
                            </button>
                          )}
                          {app.status === "Submitted" && (
                            <>
                              <button disabled={busy} onClick={() => handleStatus(app, "Completed")} className="flex items-center gap-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-3 py-1.5 rounded-lg" title="Complete review">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                              </button>
                              <button disabled={busy} onClick={() => handleStatus(app, "Draft")} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 disabled:opacity-50 rounded-lg" title="Return to draft">
                                <Undo2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {app.status !== "Completed" && (
                            <button disabled={busy} onClick={() => handleEdit(app)} className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 disabled:opacity-50 rounded-lg transition-colors" title="Edit">
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                          <button disabled={busy} onClick={() => handleDelete(app)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-50 rounded-lg transition-colors" title="Delete">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="font-bold text-slate-800 text-lg">{editing ? "Edit Appraisal" : "New Appraisal"}</h3>
              <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4" noValidate>
              {formError && <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-sm font-bold text-red-700" role="alert">{formError}</div>}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5 col-span-2 md:col-span-1">
                  <label className="text-sm font-bold text-slate-700">Employee</label>
                  <select name="staffId" defaultValue={editing?.staffId || ""} required className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-900 focus:outline-none">
                    <option value="" disabled>Select Employee</option>
                    {editing && !staffMembers.some((s) => s.id === editing.staffId) && <option value={editing.staffId}>{editing.employee}</option>}
                    {staffMembers.map((s) => <option key={s.id} value={s.id}>{s.name} - {s.role}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5 col-span-2 md:col-span-1">
                  <label className="text-sm font-bold text-slate-700">Reviewer</label>
                  <select name="reviewerId" defaultValue={editing?.reviewerId || ""} required className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-900 focus:outline-none">
                    <option value="" disabled>Select Reviewer</option>
                    {staffMembers.map((s) => <option key={s.id} value={s.id}>{s.name} - {s.role}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-bold text-slate-700">Review Cycle</label>
                  <select name="cycle" defaultValue={editing?.cycle || "Term 1"} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-900 focus:outline-none">
                    {APPRAISAL_CYCLES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-bold text-slate-700">Year</label>
                  <input name="year" type="number" min="2000" max="2100" defaultValue={editing?.year ?? thisYear} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-900 focus:outline-none" />
                </div>
                <div className="space-y-1.5 col-span-2">
                  <label className="text-sm font-bold text-slate-700">Score ({SCORE_MIN.toFixed(1)} - {SCORE_MAX.toFixed(1)}, needed to submit)</label>
                  <input name="score" type="number" step="0.1" min={SCORE_MIN} max={SCORE_MAX} defaultValue={editing?.score ?? ""} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-900 focus:outline-none" placeholder="e.g. 4.5" />
                </div>
                <div className="space-y-1.5 col-span-2">
                  <label className="text-sm font-bold text-slate-700">Reviewer comments</label>
                  <textarea name="notes" defaultValue={editing?.notes ?? ""} maxLength={2000} rows={3} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-primary-900 focus:outline-none resize-none" placeholder="Strengths, areas to improve, agreed actions..." />
                </div>
              </div>
              <div className="pt-4 flex justify-end gap-2 border-t border-slate-100 mt-6">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl transition-colors">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 disabled:opacity-50 rounded-xl transition-colors shadow-sm">
                  {saving ? "Saving..." : "Save Appraisal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
