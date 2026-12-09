"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { Plus, Clock, User, CheckCircle2, XCircle, Trash2, Edit, X, ChevronLeft, ChevronRight, Ban } from "lucide-react";
import { createInterview, updateInterview, setInterviewStatus, deleteInterview, type InterviewInput } from "@/app/actions/hr/recruitment";

const STATUSES = ["Scheduled", "Completed", "Passed", "Rejected", "Canceled"];

type InterviewData = {
  id: string;
  applicantId: string;
  staffId: string;
  scheduledDate: Date | string;
  status: string;
  feedback: string | null;
  applicant: { id: string; firstName: string; lastName: string; status: string; jobOpening: { id: string; title: string } };
  staff: { id: string; firstName: string; lastName: string };
};
type ApplicantData = { id: string; firstName: string; lastName: string; status: string; jobOpening: { id: string; title: string } };
type StaffData = { id: string; firstName: string; lastName: string; jobTitle: string };

/** yyyy-MM-ddTHH:mm in the browser's local time, for <input type="datetime-local">. */
function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export default function InterviewsClient({ initialInterviews, applicants, staff }: { initialInterviews: InterviewData[]; applicants: ApplicantData[]; staff: StaffData[] }) {
  const [interviews, setInterviews] = useState<InterviewData[]>(initialInterviews);
  const [activeTab, setActiveTab] = useState<"Upcoming" | "Past">("Upcoming");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<InterviewInput>({ applicantId: "", staffId: "", scheduledDate: "", status: "Scheduled", feedback: "" });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isUpcoming = (i: InterviewData) => i.status === "Scheduled";
  const counts = useMemo(() => ({
    scheduled: interviews.filter(isUpcoming).length,
    done: interviews.filter((i) => i.status === "Passed" || i.status === "Completed").length,
    off: interviews.filter((i) => i.status === "Rejected" || i.status === "Canceled").length,
    overdue: interviews.filter((i) => isUpcoming(i) && new Date(i.scheduledDate).getTime() < Date.now()).length,
  }), [interviews]);

  const byDay = useMemo(() => {
    const m = new Map<string, number>();
    interviews.forEach((i) => { const k = dayKey(new Date(i.scheduledDate)); m.set(k, (m.get(k) || 0) + 1); });
    return m;
  }, [interviews]);

  const list = useMemo(() => {
    const rows = interviews.filter((i) => (activeTab === "Upcoming" ? isUpcoming(i) : !isUpcoming(i)))
      .filter((i) => !selectedDay || dayKey(new Date(i.scheduledDate)) === selectedDay);
    return rows.sort((a, b) => (activeTab === "Upcoming" ? 1 : -1) * (new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()));
  }, [interviews, activeTab, selectedDay]);

  const changed = () => window.dispatchEvent(new Event("recruitment:changed"));
  const upsert = (row: InterviewData) => setInterviews((prev) => (prev.some((i) => i.id === row.id) ? prev.map((i) => (i.id === row.id ? row : i)) : [row, ...prev]));

  const handleOpenModal = (iv?: InterviewData) => {
    setFieldErrors({});
    setFormError("");
    if (iv) {
      setEditingId(iv.id);
      setFormData({ applicantId: iv.applicantId, staffId: iv.staffId, scheduledDate: toLocalInput(new Date(iv.scheduledDate)), status: iv.status, feedback: iv.feedback || "" });
    } else {
      setEditingId(null);
      const t = new Date(Date.now() + 86400000);
      t.setHours(10, 0, 0, 0);
      setFormData({ applicantId: "", staffId: "", scheduledDate: toLocalInput(t), status: "Scheduled", feedback: "" });
    }
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (!formData.applicantId) fe.applicantId = "Choose an applicant.";
    if (!formData.staffId) fe.staffId = "Choose an interviewer.";
    const when = new Date(formData.scheduledDate);
    if (!formData.scheduledDate || isNaN(when.getTime())) fe.scheduledDate = "Date and time are required.";
    else if (!editingId && when.getTime() < Date.now()) fe.scheduledDate = "The interview cannot be scheduled in the past.";
    setFieldErrors(fe);
    if (Object.keys(fe).length) return;
    setIsSaving(true);
    setFormError("");
    // Send an ISO instant so the server does not reinterpret the local time in its own timezone.
    const payload = { ...formData, scheduledDate: when.toISOString() };
    const res = editingId ? await updateInterview(editingId, payload) : await createInterview(payload);
    setIsSaving(false);
    if (!res.success) {
      setFieldErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    upsert(res.data as unknown as InterviewData);
    setNotice({ ok: true, text: res.message });
    setIsModalOpen(false);
    setEditingId(null);
    changed();
  };

  const handleStatus = async (iv: InterviewData, status: string) => {
    setBusyId(iv.id);
    const res = await setInterviewStatus(iv.id, status);
    setBusyId(null);
    if (!res.success) return setNotice({ ok: false, text: res.error });
    upsert(res.data as unknown as InterviewData);
    setNotice({ ok: true, text: res.message });
    changed();
  };

  const handleDelete = async (iv: InterviewData) => {
    if (!confirm(`Delete the interview with ${iv.applicant.firstName} ${iv.applicant.lastName}?`)) return;
    setBusyId(iv.id);
    const res = await deleteInterview(iv.id);
    setBusyId(null);
    if (!res.success) return setNotice({ ok: false, text: res.error });
    setInterviews((prev) => prev.filter((i) => i.id !== iv.id));
    setNotice({ ok: true, text: res.message });
    changed();
  };

  // Applicant choices: active pipeline plus (when editing) the current applicant.
  const applicantOptions = editingId
    ? [...applicants, ...interviews.filter((i) => i.id === editingId && !applicants.some((a) => a.id === i.applicantId)).map((i) => i.applicant)]
    : applicants;

  const first = month.getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const todayKey = dayKey(new Date());
  const cls = (k: string) => `w-full px-4 py-2 rounded-xl border ${fieldErrors[k] ? "border-red-400" : "border-slate-200"} focus:outline-none focus:ring-2 focus:ring-primary-500/20`;
  const err = (k: string) => (fieldErrors[k] ? <p className="text-xs text-red-600 mt-1">{fieldErrors[k]}</p> : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3 bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4">
        <h2 className="text-lg font-black text-slate-800 ml-2">Interview Schedule</h2>
        <div className="flex gap-3">
          <div className="flex bg-slate-100 rounded-xl p-1">
            {(["Upcoming", "Past"] as const).map((t) => (
              <button key={t} onClick={() => setActiveTab(t)} className={`px-4 py-1.5 text-sm font-bold rounded-lg ${activeTab === t ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{t === "Past" ? "Past / Closed" : t}</button>
            ))}
          </div>
          <button onClick={() => handleOpenModal()} className="inline-flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm shadow-md shadow-primary-900/20">
            <Plus className="w-4 h-4" />
            Schedule Interview
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className={`flex justify-between items-center px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6 text-center">
            <div className="flex items-center justify-between mb-4">
              <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Previous month" className="p-1 rounded-lg hover:bg-slate-100"><ChevronLeft className="w-4 h-4" /></button>
              <h3 className="font-bold text-slate-800">{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h3>
              <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Next month" className="p-1 rounded-lg hover:bg-slate-100"><ChevronRight className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-sm mb-2">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => <div key={d} className="text-xs font-bold text-slate-400 py-1">{d}</div>)}
              {Array.from({ length: first }).map((_, i) => <div key={`b${i}`} />)}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const k = dayKey(new Date(month.getFullYear(), month.getMonth(), i + 1));
                const n = byDay.get(k) || 0;
                return (
                  <button key={k} onClick={() => setSelectedDay(selectedDay === k ? null : k)} title={n ? `${n} interview(s)` : ""}
                    className={`relative p-2 rounded-xl flex items-center justify-center font-medium ${selectedDay === k ? "bg-secondary-500 text-white shadow-sm" : k === todayKey ? "ring-1 ring-primary-300 text-slate-800" : "hover:bg-slate-100 text-slate-700"}`}>
                    {i + 1}
                    {n > 0 && <span className={`absolute bottom-0.5 w-1.5 h-1.5 rounded-full ${selectedDay === k ? "bg-white" : "bg-amber-500"}`} />}
                  </button>
                );
              })}
            </div>
            {selectedDay && <button onClick={() => setSelectedDay(null)} className="text-xs font-bold text-primary-700 underline">Show all dates</button>}
          </div>

          <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6">
            <h3 className="font-bold text-slate-800 mb-4">Summary</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Scheduled</span><span className="font-bold text-slate-800">{counts.scheduled}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Overdue (not yet marked)</span><span className="font-bold text-amber-600">{counts.overdue}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Completed / Passed</span><span className="font-bold text-emerald-600">{counts.done}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Canceled / Rejected</span><span className="font-bold text-rose-500">{counts.off}</span></div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          {list.length === 0 ? (
            <div className="text-center py-12 bg-white/50 rounded-3xl border border-slate-200/50">
              <p className="text-slate-500 font-medium">
                {interviews.length === 0 ? "No interviews yet. Schedule one for an applicant in the pipeline." : `No ${activeTab.toLowerCase()} interviews${selectedDay ? " on this day" : ""}.`}
              </p>
              {applicants.length === 0 && (
                <Link href="/dashboard/human-resources/recruitment/applicants" className="text-sm font-bold text-primary-700 underline">Add applicants first</Link>
              )}
            </div>
          ) : list.map((iv) => {
            const when = new Date(iv.scheduledDate);
            const overdue = isUpcoming(iv) && when.getTime() < Date.now();
            return (
              <div key={iv.id} data-interview={`${iv.applicant.firstName} ${iv.applicant.lastName}`} className={`bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 ${busyId === iv.id ? "opacity-60" : ""}`}>
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-primary-50 text-primary-600 rounded-2xl"><User className="w-6 h-6" /></div>
                  <div>
                    <h4 className="text-lg font-black text-slate-800">{iv.applicant.firstName} {iv.applicant.lastName}</h4>
                    <p className="text-sm font-bold text-primary-600 mb-2">{iv.applicant.jobOpening?.title || "No role"}</p>
                    <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-500">
                      <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" />{when.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>
                      <span><span className="font-bold text-slate-700">Interviewer:</span> {iv.staff.firstName} {iv.staff.lastName}</span>
                    </div>
                    {iv.feedback && <p className="text-xs text-slate-600 mt-2 italic">“{iv.feedback}”</p>}
                  </div>
                </div>
                <div className="flex flex-col md:items-end gap-3 border-t md:border-t-0 md:border-l border-slate-100 pt-4 md:pt-0 md:pl-6 min-w-[200px]">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${iv.status === "Scheduled" ? (overdue ? "bg-orange-100 text-orange-700" : "bg-amber-50 text-amber-600") : iv.status === "Passed" || iv.status === "Completed" ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>
                    {overdue ? "Scheduled (overdue)" : iv.status}
                  </span>
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    {isUpcoming(iv) && (
                      <>
                        <button disabled={busyId === iv.id} onClick={() => handleStatus(iv, "Passed")} className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-xl" title="Mark as Passed" aria-label="Mark as Passed"><CheckCircle2 className="w-5 h-5" /></button>
                        <button disabled={busyId === iv.id} onClick={() => handleStatus(iv, "Rejected")} className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl" title="Mark as Rejected" aria-label="Mark as Rejected"><XCircle className="w-5 h-5" /></button>
                        <button disabled={busyId === iv.id} onClick={() => handleStatus(iv, "Canceled")} className="p-2 text-slate-500 hover:bg-slate-100 rounded-xl" title="Cancel interview" aria-label="Cancel interview"><Ban className="w-5 h-5" /></button>
                      </>
                    )}
                    <button onClick={() => handleOpenModal(iv)} className="p-2 text-primary-600 hover:bg-primary-50 rounded-xl" title="Edit / add feedback" aria-label="Edit interview"><Edit className="w-5 h-5" /></button>
                    <button disabled={busyId === iv.id} onClick={() => handleDelete(iv)} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl" title="Delete" aria-label="Delete interview"><Trash2 className="w-5 h-5" /></button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <form noValidate onSubmit={handleSave} role="dialog" aria-label={editingId ? "Edit Interview" : "Schedule Interview"} className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-xl font-black text-slate-800">{editingId ? "Edit Interview" : "Schedule Interview"}</h2>
              <button type="button" onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-50"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              {formError && <p className="text-sm font-bold text-red-600 bg-red-50 rounded-xl px-3 py-2">{formError}</p>}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Applicant</label>
                <select name="applicantId" value={formData.applicantId} onChange={(e) => setFormData({ ...formData, applicantId: e.target.value })} className={cls("applicantId")} disabled={!!editingId}>
                  <option value="">Select applicant...</option>
                  {applicantOptions.map((a) => <option key={a.id} value={a.id}>{a.firstName} {a.lastName} — {a.jobOpening?.title} ({a.status})</option>)}
                </select>
                {err("applicantId")}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Interviewer</label>
                <select name="staffId" value={formData.staffId} onChange={(e) => setFormData({ ...formData, staffId: e.target.value })} className={cls("staffId")}>
                  <option value="">Select staff member...</option>
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} — {s.jobTitle}</option>)}
                </select>
                {err("staffId")}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Date & Time</label>
                <input name="scheduledDate" type="datetime-local" min={editingId ? undefined : toLocalInput(new Date())} value={formData.scheduledDate} onChange={(e) => setFormData({ ...formData, scheduledDate: e.target.value })} className={cls("scheduledDate")} />
                {err("scheduledDate")}
              </div>
              {editingId && (
                <>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">Status</label>
                    <select name="status" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={cls("status")}>
                      {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    {err("status")}
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">Feedback</label>
                    <textarea name="feedback" rows={3} value={formData.feedback || ""} onChange={(e) => setFormData({ ...formData, feedback: e.target.value })} className={cls("feedback")} placeholder="Panel notes, scores, recommendation" />
                  </div>
                </>
              )}
            </div>
            <div className="p-6 border-t border-slate-100 flex justify-end gap-3 bg-slate-50/50">
              <button type="button" onClick={() => setIsModalOpen(false)} disabled={isSaving} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
              <button type="submit" disabled={isSaving} className="px-4 py-2 text-sm font-bold text-white bg-primary-600 hover:bg-primary-700 rounded-xl shadow-sm disabled:opacity-50">{isSaving ? "Saving..." : editingId ? "Save Changes" : "Schedule"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
