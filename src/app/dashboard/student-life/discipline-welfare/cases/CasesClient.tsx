"use client";

import React, { useMemo, useState } from "react";
import { Search, Plus, ShieldAlert, Edit, Trash2, CheckCircle2, RotateCcw } from "lucide-react";
import {
  createDisciplineCase,
  updateDisciplineCase,
  deleteDisciplineCase,
  setDisciplineCaseStatus,
  type CaseRow,
} from "@/app/actions/student-life/discipline";
import { SEVERITIES, CASE_STATUSES, labelOf } from "../constants";
import { Banner, Field, ModalShell, StudentPicker, fieldCls, fmtDate, dayInput, notifyChanged, type StudentOption, type StaffOption } from "../ui";

type FormData = { students: StudentOption[]; staff: StaffOption[]; myStaffId: string; myName: string };
type Msg = { type: "ok" | "err"; text: string } | null;

const emptyForm = (myStaffId: string) => ({
  studentId: "",
  reportedById: myStaffId,
  incidentDate: dayInput(),
  severity: "MINOR",
  description: "",
  actionTaken: "",
  status: "OPEN",
});

export default function CasesClient({ initialCases, formData, loadError, openNew }: { initialCases: CaseRow[]; formData: FormData; loadError?: string; openNew?: boolean }) {
  const [cases, setCases] = useState<CaseRow[]>(initialCases);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [msg, setMsg] = useState<Msg>(loadError ? { type: "err", text: loadError } : null);

  const [isModalOpen, setIsModalOpen] = useState(!!openNew);
  const [editingCase, setEditingCase] = useState<CaseRow | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(emptyForm(formData.myStaffId));

  const [closing, setClosing] = useState<CaseRow | null>(null);
  const [closeNote, setCloseNote] = useState("");
  const [closeErr, setCloseErr] = useState("");
  const [busyId, setBusyId] = useState("");

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  const openNewModal = () => {
    setEditingCase(null);
    setForm(emptyForm(formData.myStaffId));
    setErrors({});
    setFormError("");
    setIsModalOpen(true);
  };

  const openEditModal = (c: CaseRow) => {
    setEditingCase(c);
    setForm({
      studentId: c.studentId,
      reportedById: c.reportedById,
      incidentDate: dayInput(c.incidentDate),
      severity: c.severity,
      description: c.description,
      actionTaken: c.actionTaken,
      status: c.status,
    });
    setErrors({});
    setFormError("");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (!form.studentId) fe.studentId = "Select a student.";
    if (!form.reportedById) fe.reportedById = "Select who reported it.";
    if (!form.incidentDate) fe.incidentDate = "Enter the incident date.";
    if (form.description.trim().length < 5) fe.description = "Describe the incident (at least 5 characters).";
    if (form.status === "RESOLVED" && !form.actionTaken.trim()) fe.actionTaken = "Record the action taken before closing.";
    if (Object.keys(fe).length) {
      setErrors(fe);
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setIsSubmitting(true);
    setFormError("");
    const res = editingCase ? await updateDisciplineCase(editingCase.id, form) : await createDisciplineCase(form);
    setIsSubmitting(false);
    if (!res.success) {
      setErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    const row = res.data;
    setCases((prev) => (editingCase ? prev.map((c) => (c.id === row.id ? row : c)) : [row, ...prev]));
    setIsModalOpen(false);
    setMsg({ type: "ok", text: editingCase ? `Case ${row.ref} updated.` : `Case ${row.ref} logged for ${row.student?.name ?? "the student"}.` });
    notifyChanged();
  };

  const handleDelete = async (c: CaseRow) => {
    if (!confirm(`Delete case ${c.ref} for ${c.student?.name ?? "this student"}? This cannot be undone.`)) return;
    setBusyId(c.id);
    const res = await deleteDisciplineCase(c.id);
    setBusyId("");
    if (res.success) {
      setCases((prev) => prev.filter((x) => x.id !== c.id));
      setMsg({ type: "ok", text: `Case ${c.ref} deleted.` });
      notifyChanged();
    } else setMsg({ type: "err", text: res.error });
  };

  const handleReopen = async (c: CaseRow) => {
    setBusyId(c.id);
    const res = await setDisciplineCaseStatus(c.id, "OPEN");
    setBusyId("");
    if (res.success) {
      setCases((prev) => prev.map((x) => (x.id === c.id ? res.data : x)));
      setMsg({ type: "ok", text: `Case ${c.ref} reopened.` });
      notifyChanged();
    } else setMsg({ type: "err", text: res.error });
  };

  const submitClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closing) return;
    if (!closeNote.trim() && !closing.actionTaken) {
      setCloseErr("Record the action taken before closing the case.");
      return;
    }
    setBusyId(closing.id);
    const res = await setDisciplineCaseStatus(closing.id, "RESOLVED", closeNote);
    setBusyId("");
    if (!res.success) {
      setCloseErr(res.fieldErrors?.actionTaken || res.error);
      return;
    }
    setCases((prev) => prev.map((x) => (x.id === closing.id ? res.data : x)));
    setMsg({ type: "ok", text: `Case ${closing.ref} closed.` });
    setClosing(null);
    notifyChanged();
  };

  const filteredCases = useMemo(() => {
    const t = searchTerm.trim().toLowerCase();
    return cases.filter((c) => {
      const hay = `${c.student?.name ?? ""} ${c.student?.admissionNumber ?? ""} ${c.ref} ${c.description}`.toLowerCase();
      return (!t || hay.includes(t)) && (!statusFilter || c.status === statusFilter) && (!severityFilter || c.severity === severityFilter);
    });
  }, [cases, searchTerm, statusFilter, severityFilter]);

  const editingStudentExtra = editingCase?.student && !formData.students.some((s) => s.id === editingCase.studentId) ? editingCase.student : null;
  const reporterMissing = editingCase && !formData.staff.some((s) => s.id === editingCase.reportedById);

  return (
    <div className="p-8 space-y-6 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px] relative">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/60 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-800">Case Management</h2>
            <p className="text-xs font-bold text-slate-500">Log, track and close student discipline incidents</p>
          </div>
        </div>
        <button onClick={openNewModal} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors shadow-sm">
          <Plus className="w-4 h-4" /> New Case
        </button>
      </div>

      <Banner msg={msg} onClose={() => setMsg(null)} />

      <div className="flex flex-col md:flex-row gap-4 bg-white/40 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search student, admission no., case ref or description..."
            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className="bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm font-medium text-slate-700">
            <option value="">All statuses</option>
            {CASE_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} aria-label="Filter by severity" className="bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm font-medium text-slate-700">
            <option value="">All severities</option>
            {SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      <div className="bg-white/80 border border-slate-200/60 rounded-3xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50 border-b border-slate-200/60">
                <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">Case / Date</th>
                <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">Student</th>
                <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">Incident</th>
                <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">Severity</th>
                <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">Status</th>
                <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80">
              {filteredCases.map((c) => {
                const isHigh = c.severity === "SEVERE";
                const isMedium = c.severity === "MODERATE";
                const busy = busyId === c.id;
                return (
                  <tr key={c.id} data-case-id={c.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="p-4">
                      <div className="text-sm font-bold text-slate-700">{c.ref}</div>
                      <div className="text-xs text-slate-500 font-medium">{fmtDate(c.incidentDate)}</div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-bold text-slate-700">{c.student?.name ?? "Unknown student"}</div>
                      <div className="text-xs text-slate-500 font-medium">{c.student?.admissionNumber}{c.student?.className ? ` - ${c.student.className}` : ""}</div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-medium text-slate-700 max-w-[260px] truncate" title={c.description}>{c.description}</div>
                      {c.actionTaken && <div className="text-xs text-slate-500 max-w-[260px] truncate" title={c.actionTaken}>Action: {c.actionTaken}</div>}
                      <div className="text-[10px] text-slate-400 font-bold uppercase mt-0.5">
                        Reported by {c.reportedBy || "-"}{c.addedBy ? ` · Added by ${c.addedBy}` : ""}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                        isHigh ? "bg-rose-50 text-rose-700 border-rose-200" : isMedium ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isHigh ? "bg-rose-500" : isMedium ? "bg-amber-500" : "bg-slate-400"}`}></span>
                        {labelOf(SEVERITIES, c.severity)}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 text-[10px] font-black uppercase tracking-wider border rounded ${c.status === "RESOLVED" ? "bg-emerald-50 text-emerald-600 border-emerald-200" : "bg-rose-50 text-rose-600 border-rose-200"}`}>
                        {c.status === "RESOLVED" ? "Closed" : "Open"}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-1">
                        {c.status === "OPEN" ? (
                          <button disabled={busy} onClick={() => { setClosing(c); setCloseNote(c.actionTaken); setCloseErr(""); }} title="Close case" aria-label="Close case" className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg disabled:opacity-40">
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <button disabled={busy} onClick={() => handleReopen(c)} title="Reopen case" aria-label="Reopen case" className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg disabled:opacity-40">
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        <button disabled={busy} onClick={() => openEditModal(c)} title="Edit case" aria-label="Edit case" className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg disabled:opacity-40">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button disabled={busy} onClick={() => handleDelete(c)} title="Delete case" aria-label="Delete case" className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-40">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredCases.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-slate-500 text-sm">
                    {cases.length === 0 ? "No discipline cases yet. Use New Case to log an incident." : "No cases match your search or filters."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <ModalShell title={editingCase ? `Edit Case ${editingCase.ref}` : "New Case"} onClose={() => setIsModalOpen(false)}>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {formError && <p role="alert" className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{formError}</p>}
            <Field label="Student" error={errors.studentId}>
              <StudentPicker students={formData.students} value={form.studentId} onChange={(id) => set("studentId", id)} error={errors.studentId} extra={editingStudentExtra} />
            </Field>
            <Field label="Reported by" error={errors.reportedById}>
              <select name="reportedById" value={form.reportedById} onChange={(e) => set("reportedById", e.target.value)} className={fieldCls(errors.reportedById)}>
                <option value="">Select staff member</option>
                {reporterMissing && <option value={editingCase!.reportedById}>{editingCase!.reportedBy || "Former staff"}</option>}
                {formData.staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.jobTitle ? ` - ${s.jobTitle}` : ""}</option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Incident date" error={errors.incidentDate}>
                <input name="incidentDate" type="date" max={dayInput()} value={form.incidentDate} onChange={(e) => set("incidentDate", e.target.value)} className={fieldCls(errors.incidentDate)} />
              </Field>
              <Field label="Severity" error={errors.severity}>
                <select name="severity" value={form.severity} onChange={(e) => set("severity", e.target.value)} className={fieldCls(errors.severity)}>
                  {SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Description" error={errors.description}>
              <textarea name="description" value={form.description} onChange={(e) => set("description", e.target.value)} className={`${fieldCls(errors.description)} min-h-[80px]`} placeholder="What happened, where and who was involved..." />
            </Field>
            <Field label="Action taken" error={errors.actionTaken} hint="Required when closing the case.">
              <textarea name="actionTaken" value={form.actionTaken} onChange={(e) => set("actionTaken", e.target.value)} className={`${fieldCls(errors.actionTaken)} min-h-[60px]`} placeholder="e.g. Warning letter, parent meeting, detention" />
            </Field>
            <Field label="Status" error={errors.status}>
              <select name="status" value={form.status} onChange={(e) => set("status", e.target.value)} className={fieldCls(errors.status)}>
                {CASE_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </Field>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200">Cancel</button>
              <button type="submit" disabled={isSubmitting} className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50">
                {isSubmitting ? "Saving..." : "Save Case"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {closing && (
        <ModalShell title={`Close Case ${closing.ref}`} onClose={() => setClosing(null)}>
          <form onSubmit={submitClose} noValidate className="space-y-4">
            <p className="text-sm text-slate-600">{closing.student?.name}: {closing.description}</p>
            <Field label="Action taken / outcome" error={closeErr}>
              <textarea name="closeNote" value={closeNote} onChange={(e) => { setCloseNote(e.target.value); setCloseErr(""); }} className={`${fieldCls(closeErr)} min-h-[80px]`} placeholder="How was the case resolved?" />
            </Field>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setClosing(null)} className="px-4 py-2 text-sm font-bold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200">Cancel</button>
              <button type="submit" disabled={busyId === closing.id} className="px-4 py-2 text-sm font-bold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-50">
                {busyId === closing.id ? "Saving..." : "Close Case"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
