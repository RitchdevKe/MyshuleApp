"use client";

import React, { useMemo, useState } from "react";
import { HeartHandshake, CheckCircle2, Plus, Clock, Edit, Trash2, Search } from "lucide-react";
import { saveIntervention, deleteIntervention, type InterventionRow } from "@/app/actions/student-life/discipline";
import { INTERVENTION_ACTIONS, INTERVENTION_STATUSES, labelOf } from "../constants";
import { Banner, Field, ModalShell, StudentPicker, fieldCls, fmtDate, dayInput, notifyChanged, type StudentOption, type StaffOption } from "../ui";

type FormData = { students: StudentOption[]; staff: StaffOption[]; myStaffId: string; myName: string };
type Msg = { type: "ok" | "err"; text: string } | null;

function blank(myName: string, staffNames: string[]) {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return { studentId: "", issue: "", goal: "", action: "", staff: staffNames.includes(myName) ? myName : "", status: "OPEN", progress: "0", nextReview: dayInput(d.toISOString()) };
}

export default function InterventionsClient({ initial, formData, loadError }: { initial: InterventionRow[]; formData: FormData; loadError?: string }) {
  const staffNames = useMemo(() => formData.staff.map((s) => s.name), [formData.staff]);
  const [items, setItems] = useState(initial);
  const [msg, setMsg] = useState<Msg>(loadError ? { type: "err", text: loadError } : null);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<InterventionRow | null>(null);
  const [form, setForm] = useState(blank(formData.myName, staffNames));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  const summary = useMemo(() => {
    const total = items.length;
    return {
      total,
      active: items.filter((i) => i.status === "OPEN").length,
      monitoring: items.filter((i) => i.status === "MONITORING").length,
      completed: items.filter((i) => i.status === "RESOLVED").length,
      avgProgress: total ? Math.round(items.reduce((a, c) => a + c.progress, 0) / total) : 0,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return items.filter((i) => (!t || `${i.student?.name ?? ""} ${i.issue} ${i.goal} ${i.staff}`.toLowerCase().includes(t)) && (!statusFilter || i.status === statusFilter));
  }, [items, q, statusFilter]);

  const openModal = (inv?: InterventionRow) => {
    setEditing(inv ?? null);
    setForm(
      inv
        ? { studentId: inv.studentId, issue: inv.issue, goal: inv.goal, action: inv.action, staff: inv.staff, status: inv.status, progress: String(inv.progress), nextReview: dayInput(inv.nextReview) }
        : blank(formData.myName, staffNames),
    );
    setErrors({});
    setFormError("");
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (!form.studentId) fe.studentId = "Select a student.";
    if (form.issue.trim().length < 3) fe.issue = "Describe the concern.";
    if (form.goal.trim().length < 3) fe.goal = "State the goal of the plan.";
    if (!form.action) fe.action = "Select the support action.";
    if (!form.staff) fe.staff = "Select the responsible staff member.";
    const p = Number(form.progress);
    if (form.progress === "" || !Number.isFinite(p) || p < 0 || p > 100) fe.progress = "Progress must be between 0 and 100.";
    if (!form.nextReview) fe.nextReview = "Enter the next review date.";
    if (Object.keys(fe).length) {
      setErrors(fe);
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    setFormError("");
    const res = await saveIntervention(editing?.id ?? null, { ...form, progress: p });
    setSaving(false);
    if (!res.success) {
      setErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    const row = res.data;
    setItems((prev) => (editing ? prev.map((x) => (x.id === row.id ? row : x)) : [...prev, row]).sort((a, b) => a.nextReview.localeCompare(b.nextReview)));
    setIsModalOpen(false);
    setMsg({ type: "ok", text: editing ? "Intervention updated." : `Intervention plan created for ${row.student?.name ?? "the student"}.` });
    notifyChanged();
  };

  const handleDelete = async (inv: InterventionRow) => {
    if (!confirm(`Delete the intervention plan for ${inv.student?.name ?? "this student"}? This cannot be undone.`)) return;
    setBusyId(inv.id);
    const res = await deleteIntervention(inv.id);
    setBusyId("");
    if (!res.success) {
      setMsg({ type: "err", text: res.error });
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== inv.id));
    setMsg({ type: "ok", text: "Intervention deleted." });
    notifyChanged();
  };

  const today = dayInput();
  const editingExtra = editing?.student && !formData.students.some((s) => s.id === editing.studentId) ? editing.student : null;

  return (
    <div className="p-8 space-y-6 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px]">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/60 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center">
            <HeartHandshake className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-800">Support Interventions</h2>
            <p className="text-xs font-bold text-slate-500">Behaviour and welfare support plans with review dates</p>
          </div>
        </div>
        <button onClick={() => openModal()} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 shadow-sm">
          <Plus className="w-4 h-4" /> New Intervention
        </button>
      </div>

      <Banner msg={msg} onClose={() => setMsg(null)} />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: "Total Plans", value: summary.total, color: "text-slate-800" },
          { label: "Active", value: summary.active, color: "text-indigo-600" },
          { label: "Monitoring", value: summary.monitoring, color: "text-amber-600" },
          { label: "Completed", value: summary.completed, color: "text-emerald-600" },
          { label: "Avg Progress", value: `${summary.avgProgress}%`, color: "text-blue-600" },
        ].map((stat) => (
          <div key={stat.label} className="bg-white/80 p-4 rounded-2xl border border-white shadow-sm flex flex-col items-center justify-center">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">{stat.label}</span>
            <span className={`text-2xl font-black ${stat.color}`}>{stat.value}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student, concern, goal or staff..." className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className="bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm font-medium text-slate-700">
          <option value="">All statuses</option>
          {INTERVENTION_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-14 rounded-3xl border-2 border-dashed border-slate-200 bg-white/50">
          <HeartHandshake className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-700">{items.length ? "No interventions match." : "No intervention plans yet."}</p>
          <p className="text-xs text-slate-500 mt-1">{items.length ? "Try another search or status." : "Use New Intervention to start a support plan."}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((inv) => {
            const overdue = inv.status !== "RESOLVED" && dayInput(inv.nextReview) < today;
            return (
              <div key={inv.id} data-intervention-id={inv.id} className="bg-white/80 border border-slate-200/60 rounded-3xl p-5 shadow-sm hover:shadow-md hover:border-indigo-200 transition-all flex flex-col">
                <div className="flex justify-between items-start mb-4 gap-2">
                  <div className="min-w-0">
                    <h3 className="font-black text-slate-800 text-lg truncate">{inv.student?.name ?? "Unknown student"}</h3>
                    <p className="text-xs font-bold text-slate-500 truncate">{inv.student?.className || inv.student?.admissionNumber} &bull; {inv.staff}</p>
                  </div>
                  <span className={`px-2.5 py-1 text-[10px] font-black uppercase tracking-wider border rounded shrink-0 ${
                    inv.status === "RESOLVED" ? "bg-emerald-50 text-emerald-600 border-emerald-200" : inv.status === "MONITORING" ? "bg-amber-50 text-amber-600 border-amber-200" : "bg-indigo-50 text-indigo-600 border-indigo-100"
                  }`}>
                    {labelOf(INTERVENTION_STATUSES, inv.status)}
                  </span>
                </div>
                <div className="space-y-3 mb-5 flex-1">
                  <div>
                    <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider mb-0.5">Concern</div>
                    <div className="text-sm font-medium text-slate-700 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">{inv.issue || "-"}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider mb-0.5">Goal</div>
                    <div className="text-sm font-medium text-slate-700 bg-emerald-50/50 px-3 py-1.5 rounded-lg border border-emerald-100/50 flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span className="truncate" title={inv.goal}>{inv.goal || "-"}</span>
                    </div>
                  </div>
                  <div className="text-xs font-bold text-slate-500">Action: <span className="text-slate-700">{inv.action || "-"}</span></div>
                </div>
                <div className="mb-4">
                  <div className="flex justify-between items-center text-xs font-bold mb-1">
                    <span className="text-slate-500 uppercase tracking-wider">Progress</span>
                    <span className="text-indigo-600">{inv.progress}%</span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${inv.progress === 100 ? "bg-emerald-500" : "bg-indigo-500"}`} style={{ width: `${inv.progress}%` }}></div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <div className={`flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-md border ${overdue ? "text-rose-700 bg-rose-50 border-rose-200" : "text-slate-600 bg-slate-50 border-slate-100"}`}>
                    <Clock className="w-3.5 h-3.5" />
                    {overdue ? "Review overdue: " : "Review: "}{fmtDate(inv.nextReview)}
                  </div>
                  <div className="flex items-center gap-2">
                    <button disabled={busyId === inv.id} onClick={() => openModal(inv)} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg disabled:opacity-40" title="Edit" aria-label="Edit intervention">
                      <Edit className="w-4 h-4" />
                    </button>
                    <button disabled={busyId === inv.id} onClick={() => handleDelete(inv)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40" title="Delete" aria-label="Delete intervention">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {inv.addedBy && <p className="text-[10px] text-slate-400 font-bold uppercase mt-2">Added by {inv.addedBy}</p>}
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <ModalShell title={editing ? "Edit Intervention" : "New Intervention"} onClose={() => setIsModalOpen(false)} wide>
          <form onSubmit={handleSave} noValidate className="space-y-4">
            {formError && <p role="alert" className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{formError}</p>}
            <Field label="Student" error={errors.studentId}>
              <StudentPicker students={formData.students} value={form.studentId} onChange={(id) => set("studentId", id)} error={errors.studentId} extra={editingExtra} />
            </Field>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Concern" error={errors.issue}>
                <input name="issue" value={form.issue} onChange={(e) => set("issue", e.target.value)} placeholder="e.g. Repeated absenteeism" className={fieldCls(errors.issue)} />
              </Field>
              <Field label="Goal" error={errors.goal}>
                <input name="goal" value={form.goal} onChange={(e) => set("goal", e.target.value)} placeholder="e.g. Attendance above 90%" className={fieldCls(errors.goal)} />
              </Field>
              <Field label="Support action" error={errors.action}>
                <select name="action" value={form.action} onChange={(e) => set("action", e.target.value)} className={fieldCls(errors.action)}>
                  <option value="">Select action</option>
                  {form.action && !(INTERVENTION_ACTIONS as readonly string[]).includes(form.action) && <option>{form.action}</option>}
                  {INTERVENTION_ACTIONS.map((a) => <option key={a}>{a}</option>)}
                </select>
              </Field>
              <Field label="Responsible staff" error={errors.staff}>
                <select name="staff" value={form.staff} onChange={(e) => set("staff", e.target.value)} className={fieldCls(errors.staff)}>
                  <option value="">Select staff member</option>
                  {form.staff && !staffNames.includes(form.staff) && <option>{form.staff}</option>}
                  {formData.staff.map((s) => <option key={s.id} value={s.name}>{s.name}{s.jobTitle ? ` - ${s.jobTitle}` : ""}</option>)}
                </select>
              </Field>
              <Field label="Status" error={errors.status}>
                <select name="status" value={form.status} onChange={(e) => set("status", e.target.value)} className={fieldCls(errors.status)}>
                  {INTERVENTION_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Next review date" error={errors.nextReview}>
                <input name="nextReview" type="date" value={form.nextReview} onChange={(e) => set("nextReview", e.target.value)} className={fieldCls(errors.nextReview)} />
              </Field>
              <Field label={`Progress (${form.progress || 0}%)`} error={errors.progress}>
                <input name="progress" type="number" min={0} max={100} step={5} value={form.progress} onChange={(e) => set("progress", e.target.value)} className={fieldCls(errors.progress)} />
              </Field>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50">
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Plan"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
