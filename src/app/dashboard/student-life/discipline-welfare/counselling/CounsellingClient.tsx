"use client";

import React, { useMemo, useState } from "react";
import { Stethoscope, Lock, Calendar, Search, ShieldAlert, FileText, Edit2, Trash2, Plus, Eye, EyeOff } from "lucide-react";
import {
  saveCounsellingSession,
  deleteCounsellingSession,
  getCounsellingNotes,
  getCounsellingAccessLog,
  type SessionRow,
} from "@/app/actions/student-life/discipline";
import { SESSION_STATUSES, SESSION_TYPES, labelOf } from "../constants";
import { Banner, Field, ModalShell, StudentPicker, fieldCls, fmtDateTime, dayInput, timeInput, notifyChanged, type StudentOption, type StaffOption } from "../ui";

type FormData = { students: StudentOption[]; staff: StaffOption[]; myStaffId: string; myName: string };
type LogRow = Awaited<ReturnType<typeof getCounsellingAccessLog>>[number];
type Msg = { type: "ok" | "err"; text: string } | null;

const ACTION_LABEL: Record<string, string> = { VIEW_NOTES: "Opened notes", CREATE: "Created session", UPDATE: "Edited session", DELETE: "Deleted session" };

export default function CounsellingClient({ initialSessions, initialLog, formData, loadError }: { initialSessions: SessionRow[]; initialLog: LogRow[]; formData: FormData; loadError?: string }) {
  const [sessions, setSessions] = useState(initialSessions);
  const [log, setLog] = useState(initialLog);
  const [msg, setMsg] = useState<Msg>(loadError ? { type: "err", text: loadError } : null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Confidential notes are fetched one session at a time (each open is audited) and kept only in memory.
  const [openNotes, setOpenNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<SessionRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [notesLoaded, setNotesLoaded] = useState(true);
  const counselorNames = useMemo(() => formData.staff.map((s) => s.name), [formData.staff]);
  const [form, setForm] = useState({ studentId: "", date: dayInput(), time: "09:00", counselor: "", category: "Weekly Session", status: "OPEN", notes: "" });

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k === "date" || k === "time" ? "sessionDate" : k]: "" }));
  };

  const refreshLog = async () => setLog(await getCounsellingAccessLog());

  const openNew = () => {
    setEditing(null);
    setForm({ studentId: "", date: dayInput(), time: "09:00", counselor: formData.myName && counselorNames.includes(formData.myName) ? formData.myName : "", category: "Weekly Session", status: "OPEN", notes: "" });
    setNotesLoaded(true);
    setErrors({});
    setFormError("");
    setIsModalOpen(true);
  };

  const openEdit = (s: SessionRow) => {
    setEditing(s);
    const known = openNotes[s.id];
    setForm({ studentId: s.studentId, date: dayInput(s.sessionDate), time: timeInput(s.sessionDate), counselor: s.counselor, category: s.category, status: s.status, notes: known ?? "" });
    setNotesLoaded(known !== undefined || !s.hasNotes);
    setErrors({});
    setFormError("");
    setIsModalOpen(true);
  };

  const loadNotesFor = async (id: string) => {
    setBusyId(id);
    const res = await getCounsellingNotes(id);
    setBusyId("");
    if (!res.success) {
      setMsg({ type: "err", text: res.error });
      return null;
    }
    setOpenNotes((n) => ({ ...n, [id]: res.notes }));
    refreshLog();
    return res.notes;
  };

  const toggleNotes = async (s: SessionRow) => {
    if (openNotes[s.id] !== undefined) {
      setOpenNotes((n) => {
        const { [s.id]: _, ...rest } = n;
        return rest;
      });
      return;
    }
    await loadNotesFor(s.id);
  };

  const loadNotesIntoForm = async () => {
    if (!editing) return;
    const notes = await loadNotesFor(editing.id);
    if (notes !== null) {
      setForm((f) => ({ ...f, notes }));
      setNotesLoaded(true);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (!form.studentId) fe.studentId = "Select a student.";
    if (!form.date || !form.time) fe.sessionDate = "Enter the session date and time.";
    if (form.counselor.trim().length < 2) fe.counselor = "Select the counsellor.";
    if (Object.keys(fe).length) {
      setErrors(fe);
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    setFormError("");
    const payload = {
      studentId: form.studentId,
      sessionDate: new Date(`${form.date}T${form.time}`).toISOString(),
      counselor: form.counselor,
      category: form.category,
      status: form.status,
      ...(notesLoaded ? { notes: form.notes } : {}),
    };
    const res = await saveCounsellingSession(editing?.id ?? null, payload);
    setSaving(false);
    if (!res.success) {
      setErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    const row = res.data;
    setSessions((prev) => (editing ? prev.map((x) => (x.id === row.id ? row : x)) : [row, ...prev]).sort((a, b) => b.sessionDate.localeCompare(a.sessionDate)));
    if (notesLoaded && openNotes[row.id] !== undefined) setOpenNotes((n) => ({ ...n, [row.id]: form.notes.trim() }));
    setIsModalOpen(false);
    setMsg({ type: "ok", text: editing ? "Session updated." : `Session scheduled for ${row.student?.name ?? "the student"}.` });
    notifyChanged();
    refreshLog();
  };

  const handleDelete = async (s: SessionRow) => {
    if (!confirm(`Delete the ${s.category} session for ${s.student?.name ?? "this student"}? Its notes will be deleted too.`)) return;
    setBusyId(s.id);
    const res = await deleteCounsellingSession(s.id);
    setBusyId("");
    if (!res.success) {
      setMsg({ type: "err", text: res.error });
      return;
    }
    setSessions((prev) => prev.filter((x) => x.id !== s.id));
    setMsg({ type: "ok", text: "Session deleted." });
    notifyChanged();
    refreshLog();
  };

  const filtered = useMemo(() => {
    const t = searchQuery.trim().toLowerCase();
    return sessions.filter(
      (a) => (!t || `${a.student?.name ?? ""} ${a.student?.admissionNumber ?? ""} ${a.counselor} ${a.category}`.toLowerCase().includes(t)) && (!statusFilter || a.status === statusFilter),
    );
  }, [sessions, searchQuery, statusFilter]);

  const summary = useMemo(
    () => ({
      total: sessions.length,
      completed: sessions.filter((a) => a.status === "RESOLVED").length,
      inProgress: sessions.filter((a) => a.status === "IN_PROGRESS").length,
      scheduled: sessions.filter((a) => a.status === "OPEN").length,
    }),
    [sessions],
  );

  const editingExtra = editing?.student && !formData.students.some((s) => s.id === editing.studentId) ? editing.student : null;

  return (
    <div className="p-8 space-y-6 bg-slate-50/30 rounded-3xl min-h-[600px]">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-teal-900 p-5 rounded-2xl border border-teal-800 shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-teal-800 text-teal-100 rounded-xl flex items-center justify-center border border-teal-700">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              Counselling
              <span className="px-2 py-0.5 bg-rose-500 text-white text-[10px] uppercase tracking-wider rounded border border-rose-400 flex items-center gap-1">
                <Lock className="w-3 h-3" /> Confidential
              </span>
            </h2>
            <p className="text-xs font-bold text-teal-200">Session notes stay hidden until opened; every opening is logged.</p>
          </div>
        </div>
        <button onClick={openNew} className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 border border-teal-500">
          <Plus className="w-4 h-4" /> New Session
        </button>
      </div>

      <Banner msg={msg} onClose={() => setMsg(null)} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { v: summary.total, l: "Total Sessions", c: "text-slate-800" },
          { v: summary.scheduled, l: "Scheduled", c: "text-blue-600" },
          { v: summary.inProgress, l: "In Progress", c: "text-amber-600" },
          { v: summary.completed, l: "Completed", c: "text-emerald-600" },
        ].map((k) => (
          <div key={k.l} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center">
            <span className={`text-3xl font-black ${k.c}`}>{k.v}</span>
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-1">{k.l}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-3xl shadow-sm p-6">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-400" /> Sessions
            </h3>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700">
              <option value="">All statuses</option>
              {SESSION_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div className="relative mb-5">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input type="text" placeholder="Search by student, counsellor or type..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500/20" />
          </div>

          <div className="space-y-3">
            {filtered.length > 0 ? (
              filtered.map((s) => {
                const notes = openNotes[s.id];
                const busy = busyId === s.id;
                return (
                  <div key={s.id} data-session-id={s.id} className="p-4 bg-slate-50 hover:bg-slate-100/50 rounded-2xl border border-slate-100">
                    <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
                      <div className="text-xs font-black text-slate-500 w-32 shrink-0">{fmtDateTime(s.sessionDate)}</div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold text-slate-800 truncate">{s.student?.name ?? "Unknown student"} <span className="text-xs font-medium text-slate-400">{s.student?.className}</span></div>
                        <div className="text-xs font-medium text-slate-500 truncate mt-0.5">Counsellor: {s.counselor} &bull; {s.category}{s.addedBy ? ` · Added by ${s.addedBy}` : ""}</div>
                        <div className={`mt-2 inline-flex px-2 py-0.5 text-[10px] font-black uppercase tracking-wider border rounded ${
                          s.status === "RESOLVED" ? "bg-emerald-50 text-emerald-600 border-emerald-200" : s.status === "IN_PROGRESS" ? "bg-amber-50 text-amber-600 border-amber-200" : s.status === "REFERRED" ? "bg-violet-50 text-violet-600 border-violet-200" : "bg-blue-50 text-blue-600 border-blue-200"
                        }`}>
                          {labelOf(SESSION_STATUSES, s.status)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {s.hasNotes && (
                          <button disabled={busy} onClick={() => toggleNotes(s)} className="px-2 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-50 rounded-xl flex items-center gap-1 disabled:opacity-40" title={notes !== undefined ? "Hide notes" : "Open confidential notes (logged)"}>
                            {notes !== undefined ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />} {busy ? "Opening..." : notes !== undefined ? "Hide notes" : "Notes"}
                          </button>
                        )}
                        <button disabled={busy} onClick={() => openEdit(s)} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl disabled:opacity-40" title="Edit session" aria-label="Edit session">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button disabled={busy} onClick={() => handleDelete(s)} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl disabled:opacity-40" title="Delete session" aria-label="Delete session">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {notes !== undefined && (
                      <div className="mt-3 p-3 bg-white border border-teal-100 rounded-xl text-sm text-slate-700 whitespace-pre-wrap" data-notes>
                        {notes || <span className="text-slate-400">No notes recorded.</span>}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="text-center py-12 px-4 rounded-2xl border-2 border-dashed border-slate-200">
                <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                <h3 className="text-sm font-bold text-slate-700 mb-1">{sessions.length ? "No sessions match" : "No counselling sessions yet"}</h3>
                <p className="text-xs font-medium text-slate-500">{sessions.length ? "Try another search or status." : "Use New Session to schedule one."}</p>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-sm p-6">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4">Recent Access Log</h3>
            <div className="space-y-2">
              {log.length === 0 && <p className="text-xs text-slate-400">No counselling activity recorded yet.</p>}
              {log.map((l) => (
                <div key={l.id} className="flex items-center gap-3 p-2 rounded-xl">
                  <div className="w-8 h-8 bg-teal-50 text-teal-600 rounded-lg flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-700 truncate">{l.user}</div>
                    <div className="text-[10px] font-bold uppercase text-slate-400 truncate">{ACTION_LABEL[l.action] ?? l.action}{l.student ? ` · ${l.student}` : ""}</div>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 whitespace-nowrap">{fmtDateTime(l.at)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 flex gap-4 shadow-sm">
            <div className="w-10 h-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-amber-800 mb-1">Safeguarding</h4>
              <p className="text-xs font-medium text-amber-700 leading-relaxed">
                Notes are never shown on the overview or reports. Opening, adding, editing or deleting a session is recorded in the school audit log with your name.
              </p>
            </div>
          </div>
        </div>
      </div>

      {isModalOpen && (
        <ModalShell title={editing ? "Edit Session" : "New Session"} onClose={() => setIsModalOpen(false)}>
          <form onSubmit={handleSave} noValidate className="space-y-4">
            {formError && <p role="alert" className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{formError}</p>}
            <Field label="Student" error={errors.studentId}>
              <StudentPicker students={formData.students} value={form.studentId} onChange={(id) => set("studentId", id)} error={errors.studentId} extra={editingExtra} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Date" error={errors.sessionDate}>
                <input name="date" type="date" value={form.date} onChange={(e) => set("date", e.target.value)} className={fieldCls(errors.sessionDate)} />
              </Field>
              <Field label="Time">
                <input name="time" type="time" value={form.time} onChange={(e) => set("time", e.target.value)} className={fieldCls(errors.sessionDate)} />
              </Field>
            </div>
            <Field label="Counsellor" error={errors.counselor}>
              <select name="counselor" value={form.counselor} onChange={(e) => set("counselor", e.target.value)} className={fieldCls(errors.counselor)}>
                <option value="">Select staff member</option>
                {form.counselor && !counselorNames.includes(form.counselor) && <option value={form.counselor}>{form.counselor}</option>}
                {formData.staff.map((s) => <option key={s.id} value={s.name}>{s.name}{s.jobTitle ? ` - ${s.jobTitle}` : ""}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Session type" error={errors.category}>
                <select name="category" value={form.category} onChange={(e) => set("category", e.target.value)} className={fieldCls(errors.category)}>
                  {!(SESSION_TYPES as readonly string[]).includes(form.category) && <option value={form.category}>{form.category}</option>}
                  {SESSION_TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Status" error={errors.status}>
                <select name="status" value={form.status} onChange={(e) => set("status", e.target.value)} className={fieldCls(errors.status)}>
                  {SESSION_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Confidential notes" error={errors.notes}>
              {notesLoaded ? (
                <textarea name="notes" value={form.notes} onChange={(e) => set("notes", e.target.value)} className={`${fieldCls(errors.notes)} min-h-[100px]`} placeholder="Visible only on this page, to staff who open them." />
              ) : (
                <button type="button" onClick={loadNotesIntoForm} disabled={busyId === editing?.id} className="w-full py-2 text-xs font-bold text-teal-700 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100 disabled:opacity-50">
                  {busyId === editing?.id ? "Opening..." : "Open notes to edit (this is logged). Leave closed to keep them unchanged."}
                </button>
              )}
            </Field>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-500 hover:bg-slate-50 rounded-xl">Cancel</button>
              <button type="submit" disabled={saving} className="px-6 py-2 bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold rounded-xl disabled:opacity-50">
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Session"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
