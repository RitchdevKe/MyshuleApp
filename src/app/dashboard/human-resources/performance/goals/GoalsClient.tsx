"use client";

import React, { useState } from "react";
import { Target, TrendingUp, Plus, Flag, AlertTriangle, Pencil, Trash2, X, CheckCircle2, Loader2 } from "lucide-react";
import { saveGoal, setGoalProgress, deleteGoal } from "./actions";
import { GOAL_STATUSES, PERFORMANCE_CHANGED_EVENT, type GoalRow, type StaffOption } from "../_lib/shared";

type Form = { title: string; description: string; staffId: string; progress: number; status: string; dueDate: string };
const EMPTY: Form = { title: "", description: "", staffId: "", progress: 0, status: "On Track", dueDate: "" };
const notifyChanged = () => window.dispatchEvent(new Event(PERFORMANCE_CHANGED_EVENT));

const statusStyle = (s: string) =>
  s === "Completed" ? "bg-indigo-50 text-indigo-600" :
  s === "On Track" ? "bg-emerald-50 text-emerald-600" :
  s === "At Risk" ? "bg-amber-50 text-amber-600" : "bg-rose-50 text-rose-600";
const barStyle = (s: string) =>
  s === "Completed" ? "bg-indigo-500" : s === "On Track" ? "bg-emerald-500" : s === "At Risk" ? "bg-amber-500" : "bg-rose-500";

export default function GoalsClient({ initialGoals, staff }: { initialGoals: GoalRow[]; staff: StaffOption[] }) {
  const [goals, setGoals] = useState<GoalRow[]>(initialGoals);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<GoalRow | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState("All");

  const show = (ok: boolean, text: string) => {
    setFlash({ ok, text });
    window.setTimeout(() => setFlash(null), 6000);
  };

  const totalGoals = goals.length;
  const count = (s: string) => goals.filter((g) => g.status === s).length;
  const avgProgress = totalGoals > 0 ? Math.round(goals.reduce((acc, g) => acc + g.progress, 0) / totalGoals) : 0;
  const visible = goals.filter((g) => statusFilter === "All" || g.status === statusFilter);

  const openModal = (goal?: GoalRow) => {
    setFormError("");
    if (goal) {
      setEditing(goal);
      setForm({ title: goal.title, description: goal.description, staffId: goal.staffId, progress: goal.progress, status: goal.status, dueDate: goal.dueDate });
    } else {
      setEditing(null);
      setForm(EMPTY);
    }
    setIsModalOpen(true);
  };

  const upsert = (row?: GoalRow) => {
    if (!row) return;
    setGoals((prev) => (prev.some((g) => g.id === row.id) ? prev.map((g) => (g.id === row.id ? row : g)) : [row, ...prev]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.title.trim().length < 3) return setFormError("Enter a goal title (at least 3 characters).");
    if (!form.staffId) return setFormError("Choose the goal owner.");
    if (!form.dueDate) return setFormError("Choose a due date.");
    setFormError("");
    setSaving(true);
    const result = await saveGoal({ id: editing?.id, ...form });
    setSaving(false);
    if (!result.ok) return setFormError(result.error);
    upsert(result.row);
    setIsModalOpen(false);
    setEditing(null);
    show(true, result.message ?? "Goal saved.");
    notifyChanged();
  };

  const handleProgress = async (goal: GoalRow, progress: number) => {
    setBusyId(goal.id);
    const result = await setGoalProgress(goal.id, progress);
    setBusyId(null);
    if (!result.ok) return show(false, result.error);
    upsert(result.row);
    show(true, result.message ?? "Progress updated.");
    notifyChanged();
  };

  const handleDelete = async (goal: GoalRow) => {
    if (!confirm(`Delete the goal "${goal.title}"? This cannot be undone.`)) return;
    setBusyId(goal.id);
    const result = await deleteGoal(goal.id);
    setBusyId(null);
    if (!result.ok) return show(false, result.error);
    setGoals((prev) => prev.filter((g) => g.id !== goal.id));
    show(true, result.message ?? "Goal deleted.");
    notifyChanged();
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-black text-slate-800">Goals & KPIs</h2>
          <p className="text-sm font-medium text-slate-500 mt-1">Track individual performance targets for each staff member.</p>
        </div>
        <div className="flex gap-2">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-4 py-2 bg-white border border-slate-200/60 text-slate-700 rounded-xl font-bold text-sm shadow-sm outline-none" aria-label="Filter by status">
            <option value="All">All statuses</option>
            {GOAL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button onClick={() => openModal()} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20">
            <Plus className="w-4 h-4" />
            New Goal
          </button>
        </div>
      </div>

      {flash && (
        <div className={`px-4 py-3 rounded-xl text-sm font-bold ${flash.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`} role="status">
          {flash.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: "Total Goals", value: totalGoals, icon: <Target className="w-5 h-5 text-primary-500" /> },
          { label: "On Track", value: count("On Track"), icon: <CheckCircle2 className="w-5 h-5 text-emerald-500" /> },
          { label: "At Risk / Off Track", value: count("At Risk") + count("Off Track"), icon: <AlertTriangle className="w-5 h-5 text-amber-500" /> },
          { label: "Completed", value: count("Completed"), icon: <CheckCircle2 className="w-5 h-5 text-indigo-500" /> },
          { label: "Avg Progress", value: `${avgProgress}%`, icon: <TrendingUp className="w-5 h-5 text-indigo-500" /> },
        ].map((c) => (
          <div key={c.label} className="bg-white p-5 rounded-2xl border border-slate-200/60 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-500">{c.label}</span>
              {c.icon}
            </div>
            <span className="text-2xl font-black text-slate-800 mt-2">{c.value}</span>
          </div>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-3xl border border-slate-200 border-dashed">
          <Target className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-slate-800 mb-1">{goals.length === 0 ? "No goals yet" : "No goals with this status"}</h3>
          <p className="text-sm text-slate-500">{goals.length === 0 ? "Create a goal to start tracking performance." : "Choose another status filter."}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visible.map((goal) => {
            const busy = busyId === goal.id;
            const overdue = goal.status !== "Completed" && goal.dueDate < new Date().toISOString().slice(0, 10);
            return (
              <div key={goal.id} data-goal={goal.id} className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6 hover:shadow-xl transition-all duration-300 group flex flex-col relative">
                <div className="absolute top-4 right-4 flex gap-1">
                  <button disabled={busy} onClick={() => openModal(goal)} className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors" title="Edit goal">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button disabled={busy} onClick={() => handleDelete(goal)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" title="Delete goal">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2 mb-4 pr-16">
                  <span className={`px-2 py-1 text-xs font-bold rounded-lg ${statusStyle(goal.status)}`}>{goal.status}</span>
                  {overdue && <span className="px-2 py-1 text-[10px] font-black uppercase rounded-lg bg-rose-50 text-rose-600">Overdue</span>}
                </div>

                <h3 className="font-black text-slate-800 mb-1 leading-snug">{goal.title}</h3>
                {goal.description && <p className="text-xs text-slate-500 mb-2 line-clamp-2">{goal.description}</p>}
                <p className="text-xs font-bold text-slate-400 mb-6">Owner: <span className="text-slate-600">{goal.owner}</span>{goal.addedBy ? ` · added by ${goal.addedBy}` : ""}</p>

                <div className="mt-auto">
                  <div className="flex justify-between items-end mb-2">
                    <p className="text-xs font-bold text-slate-500">Progress</p>
                    <p className="text-lg font-black text-slate-800">{goal.progress}%</p>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden mb-4">
                    <div className={`h-full rounded-full ${barStyle(goal.status)}`} style={{ width: `${goal.progress}%` }}></div>
                  </div>

                  <div className="flex justify-between items-center pt-3 border-t border-slate-100 gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                      <Flag className="w-3.5 h-3.5 text-slate-400" />
                      Due: {goal.dueDate}
                    </div>
                    {busy ? (
                      <span className="text-xs font-bold text-slate-400">Saving...</span>
                    ) : goal.status !== "Completed" ? (
                      <div className="flex gap-2">
                        <button onClick={() => handleProgress(goal, Math.min(100, goal.progress + 10))} className="text-xs font-bold text-primary-600 hover:text-primary-800" title="Add 10% progress">+10%</button>
                        <button onClick={() => handleProgress(goal, 100)} className="text-xs font-bold text-emerald-600 hover:text-emerald-800">Mark complete</button>
                      </div>
                    ) : (
                      <span className="text-xs font-bold text-indigo-600">Done</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="font-black text-lg text-slate-800">{editing ? "Edit Goal" : "New Goal"}</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4" noValidate>
              {formError && <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-sm font-bold text-red-700" role="alert">{formError}</div>}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Title</label>
                <input name="title" type="text" value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500" placeholder="e.g. Improve Form 2 maths mean score" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Description (optional)</label>
                <textarea name="description" value={form.description} maxLength={2000} rows={2} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 resize-none" placeholder="How will success be measured?" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Owner</label>
                <select name="staffId" value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500">
                  <option value="" disabled>Select Owner</option>
                  {editing && !staff.some((s) => s.id === editing.staffId) && <option value={editing.staffId}>{editing.owner}</option>}
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.department})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Status</label>
                  <select name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value, progress: e.target.value === "Completed" ? 100 : form.progress })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500">
                    {GOAL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Due Date</label>
                  <input name="dueDate" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500" />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700">Progress</label>
                  <span className="text-xs font-bold text-slate-500">{form.progress}%</span>
                </div>
                <input name="progress" type="range" min="0" max="100" step="5" value={form.progress} onChange={(e) => {
                  const p = parseInt(e.target.value, 10);
                  setForm({ ...form, progress: p, status: p === 100 ? "Completed" : form.status === "Completed" ? "On Track" : form.status });
                }} className="w-full accent-primary-600" />
              </div>
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} disabled={saving} className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm transition-colors disabled:opacity-70">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-colors shadow-sm shadow-primary-900/20 disabled:opacity-70">
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {saving ? "Saving..." : editing ? "Save Changes" : "Create Goal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
