"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Filter, Search, Mail, Phone, Plus, Trash2, Edit, X, UserCheck, CalendarDays } from "lucide-react";
import {
  createApplicant, updateApplicant, deleteApplicant, updateApplicantStage, hireApplicant,
  type ApplicantInput, type HireInput,
} from "@/app/actions/hr/recruitment";

const STAGES = ["Applied", "Shortlisted", "Interview", "Offered", "Hired", "Rejected"] as const;
const NEW_STAGES = ["Applied", "Shortlisted", "Interview", "Offered"];
const DEPARTMENTS = [
  ["ACADEMICS", "Academics"], ["ADMINISTRATION", "Administration"], ["TRANSPORT", "Transport"], ["KITCHEN", "Kitchen"], ["SUPPORT", "Support"],
];
const isOpen = (s: string) => s === "Active" || s === "Open";

type Job = { id: string; title: string; status: string; department: string | null };
type Applicant = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  jobOpeningId: string;
  status: string;
  createdAt: Date | string;
  jobOpening: { id: string; title: string; department: string | null; status: string };
  interviews: { id: string; scheduledDate: Date | string; status: string }[];
  onboarding: { onboardingId: string; staffId: string | null } | null;
};

const EMPTY: ApplicantInput = { firstName: "", lastName: "", email: "", phone: "", jobOpeningId: "", status: "Applied" };

export default function ApplicantsClient({
  applicants: initial, jobs, nextEmployeeNumber, initialJobFilter,
}: { applicants: Applicant[]; jobs: Job[]; nextEmployeeNumber: string; initialJobFilter: string }) {
  const [applicants, setApplicants] = useState<Applicant[]>(initial);
  const [search, setSearch] = useState("");
  const [filterJob, setFilterJob] = useState(initialJobFilter);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<ApplicantInput>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [hiring, setHiring] = useState<Applicant | null>(null);
  const [hireForm, setHireForm] = useState<HireInput>({ startDate: "", jobTitle: "", department: "ACADEMICS", createStaff: true, employeeNumber: "", gender: "" });
  const [staffNo, setStaffNo] = useState(nextEmployeeNumber);

  const changed = () => window.dispatchEvent(new Event("recruitment:changed"));
  const upsert = (row: Applicant) => setApplicants((prev) => (prev.some((a) => a.id === row.id) ? prev.map((a) => (a.id === row.id ? { ...a, ...row } : a)) : [row, ...prev]));

  const openForm = (app?: Applicant) => {
    setFieldErrors({});
    setFormError("");
    if (app) {
      setEditingId(app.id);
      setFormData({ firstName: app.firstName, lastName: app.lastName, email: app.email, phone: app.phone || "", jobOpeningId: app.jobOpeningId, status: app.status });
    } else {
      setEditingId(null);
      setFormData({ ...EMPTY, jobOpeningId: filterJob !== "All" && jobs.find((j) => j.id === filterJob && isOpen(j.status)) ? filterJob : "" });
    }
    setIsFormOpen(true);
  };

  const handleSave = async () => {
    const fe: Record<string, string> = {};
    if (!formData.firstName.trim()) fe.firstName = "First name is required.";
    if (!formData.lastName.trim()) fe.lastName = "Last name is required.";
    if (!formData.email.trim()) fe.email = "Email is required.";
    if (!formData.jobOpeningId) fe.jobOpeningId = "Choose a job opening.";
    setFieldErrors(fe);
    if (Object.keys(fe).length) return;
    setIsSubmitting(true);
    setFormError("");
    const res = editingId ? await updateApplicant(editingId, formData) : await createApplicant(formData);
    setIsSubmitting(false);
    if (!res.success) {
      setFieldErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    upsert(res.data as unknown as Applicant);
    setNotice({ ok: true, text: res.message });
    setIsFormOpen(false);
    setEditingId(null);
    changed();
  };

  const handleDelete = async (app: Applicant) => {
    if (!confirm(`Delete applicant ${app.firstName} ${app.lastName}${app.interviews.length ? ` and their ${app.interviews.length} interview(s)` : ""}?`)) return;
    setBusyId(app.id);
    const res = await deleteApplicant(app.id);
    setBusyId(null);
    if (!res.success) return setNotice({ ok: false, text: res.error });
    setApplicants((prev) => prev.filter((a) => a.id !== app.id));
    setNotice({ ok: true, text: res.message });
    changed();
  };

  const startHire = (app: Applicant) => {
    setFieldErrors({});
    setFormError("");
    setHireForm({
      startDate: new Date().toISOString().slice(0, 10),
      jobTitle: app.jobOpening.title,
      department: app.jobOpening.department || "ACADEMICS",
      createStaff: true,
      employeeNumber: staffNo,
      gender: "",
    });
    setHiring(app);
  };

  const moveStage = async (app: Applicant, stage: string) => {
    if (stage === "Hired") return startHire(app);
    setBusyId(app.id);
    const res = await updateApplicantStage(app.id, stage);
    setBusyId(null);
    if (!res.success) return setNotice({ ok: false, text: res.error });
    upsert(res.data as unknown as Applicant);
    setNotice({ ok: true, text: res.message });
    changed();
  };

  const confirmHire = async () => {
    if (!hiring) return;
    setIsSubmitting(true);
    setFormError("");
    setFieldErrors({});
    const res = await hireApplicant(hiring.id, hireForm);
    setIsSubmitting(false);
    if (!res.success) {
      setFieldErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    upsert(res.data as unknown as Applicant);
    if (hireForm.createStaff) {
      const n = /^EMP(\d+)$/.exec(hireForm.employeeNumber || "");
      if (n) setStaffNo(`EMP${Number(n[1]) + 1}`);
    }
    setNotice({ ok: true, text: res.message });
    setHiring(null);
    changed();
  };

  const filtered = applicants.filter((a) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || `${a.firstName} ${a.lastName} ${a.email} ${a.jobOpening?.title ?? ""}`.toLowerCase().includes(q);
    return matchesSearch && (filterJob === "All" || a.jobOpeningId === filterJob);
  });
  const count = (s: string) => applicants.filter((a) => a.status === s).length;
  const openJobs = jobs.filter((j) => isOpen(j.status));

  const cls = (k: string) => `w-full px-4 py-2 bg-slate-50 border ${fieldErrors[k] ? "border-red-400" : "border-slate-200"} rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900`;
  const err = (k: string) => (fieldErrors[k] ? <p className="text-xs text-red-600 mt-1">{fieldErrors[k]}</p> : null);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          ["In Pipeline", applicants.filter((a) => !["Hired", "Rejected"].includes(a.status)).length, <Filter key="f" className="w-6 h-6" />, "bg-emerald-50 text-emerald-600"],
          ["Shortlisted", count("Shortlisted"), <Search key="s" className="w-6 h-6" />, "bg-primary-50 text-primary-600"],
          ["Interview", count("Interview"), <CalendarDays key="c" className="w-6 h-6" />, "bg-amber-50 text-amber-600"],
          ["Hired", count("Hired"), <UserCheck key="u" className="w-6 h-6" />, "bg-indigo-50 text-indigo-600"],
        ].map(([label, value, icon, tone]) => (
          <div key={label as string} className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-2xl p-4 shadow-sm flex items-center gap-4">
            <div className={`p-3 rounded-xl ${tone}`}>{icon}</div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</p>
              <p className="text-2xl font-black text-slate-800">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {notice && (
        <div role="status" className={`flex justify-between items-center px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4 flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="flex items-center gap-2 w-full md:w-auto relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-4" />
          <input type="text" placeholder="Search by name, email or role..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full md:w-80 pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" />
        </div>
        <div className="flex gap-2 w-full md:w-auto">
          <select value={filterJob} onChange={(e) => setFilterJob(e.target.value)} className="px-4 py-2.5 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm w-full md:w-auto">
            <option value="All">All Roles</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}{isOpen(j.status) ? "" : ` (${j.status})`}</option>)}
          </select>
          <button onClick={() => openForm()} disabled={!openJobs.length} title={openJobs.length ? "" : "Open a job posting first"} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm w-full md:w-auto disabled:opacity-50">
            <Plus className="w-4 h-4" />
            Add Applicant
          </button>
        </div>
      </div>
      {!openJobs.length && (
        <p className="text-sm text-slate-500">
          There are no open job postings. <Link className="font-bold text-primary-700 underline" href="/dashboard/human-resources/recruitment/job-openings?new=1">Create one</Link> to add applicants.
        </p>
      )}

      <div className="flex gap-4 overflow-x-auto pb-4 hide-scrollbar">
        {STAGES.map((stageName) => {
          const list = filtered.filter((a) => a.status === stageName);
          return (
            <div key={stageName} data-stage={stageName} className="min-w-[280px] max-w-[280px] flex-shrink-0 flex flex-col">
              <h3 className="font-bold text-slate-700 flex items-center gap-2 mb-4 px-2">
                {stageName}
                <span className="bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full text-xs">{list.length}</span>
              </h3>
              <div className="flex flex-col gap-4">
                {list.map((a) => {
                  const next = a.interviews.find((i) => i.status === "Scheduled" && new Date(i.scheduledDate).getTime() >= Date.now());
                  return (
                    <div key={a.id} data-applicant={`${a.firstName} ${a.lastName}`} className={`bg-white/80 rounded-2xl border border-slate-200/80 shadow-sm p-4 ${busyId === a.id ? "opacity-60" : ""}`}>
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <h4 className="font-bold text-slate-800">{a.firstName} {a.lastName}</h4>
                          <p className="text-xs font-medium text-slate-500">{a.jobOpening?.title}</p>
                        </div>
                        {a.status !== "Hired" && (
                          <div className="flex gap-1">
                            <button onClick={() => openForm(a)} aria-label={`Edit ${a.firstName}`} className="p-1.5 text-slate-400 hover:bg-primary-50 hover:text-primary-600 rounded-lg"><Edit className="w-4 h-4" /></button>
                            <button onClick={() => handleDelete(a)} aria-label={`Delete ${a.firstName}`} className="p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                        <span>Applied {new Date(a.createdAt).toLocaleDateString("en-GB")}</span>
                        <div className="flex gap-2">
                          <a href={`mailto:${a.email}`} title={a.email} className="p-1.5 bg-slate-50 hover:bg-primary-50 rounded-lg"><Mail className="w-3.5 h-3.5" /></a>
                          {a.phone && <a href={`tel:${a.phone}`} title={a.phone} className="p-1.5 bg-slate-50 hover:bg-primary-50 rounded-lg"><Phone className="w-3.5 h-3.5" /></a>}
                        </div>
                      </div>
                      {next && <p className="text-[11px] font-bold text-amber-700 mt-2">Interview {new Date(next.scheduledDate).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</p>}
                      {a.status === "Hired" ? (
                        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-2 text-xs font-bold">
                          <Link href="/dashboard/human-resources/recruitment/onboarding" className="text-primary-700 underline">{a.onboarding ? "Onboarding" : "Open onboarding"}</Link>
                          {a.onboarding?.staffId ? (
                            <Link href="/dashboard/human-resources/employees/directory" className="text-emerald-700 underline">Staff record</Link>
                          ) : (
                            <span className="text-slate-400">No staff record yet</span>
                          )}
                        </div>
                      ) : (
                        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          <select aria-label={`Move ${a.firstName}`} value="" disabled={busyId === a.id} onChange={(e) => e.target.value && moveStage(a, e.target.value)} className="text-xs font-bold text-slate-600 bg-transparent cursor-pointer focus:outline-none">
                            <option value="" disabled>Move to...</option>
                            {STAGES.filter((s) => s !== stageName).map((s) => <option key={s} value={s}>{s === "Hired" ? "Hired (hire...)" : s}</option>)}
                          </select>
                          {(a.status === "Offered" || a.status === "Interview") && (
                            <button onClick={() => startHire(a)} className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold">
                              <UserCheck className="w-3 h-3" /> Hire
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {list.length === 0 && (
                  <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center">
                    <p className="text-sm font-medium text-slate-400">No applicants</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-label={editingId ? "Edit Applicant" : "Add Applicant"} className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-black text-slate-800 mb-4">{editingId ? "Edit Applicant" : "Add Applicant"}</h2>
            {formError && <p className="text-sm font-bold text-red-600 bg-red-50 rounded-xl px-3 py-2 mb-3">{formError}</p>}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">First Name</label>
                  <input name="firstName" value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} className={cls("firstName")} />
                  {err("firstName")}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Last Name</label>
                  <input name="lastName" value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} className={cls("lastName")} />
                  {err("lastName")}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Email</label>
                <input name="email" type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className={cls("email")} />
                {err("email")}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Phone (optional)</label>
                <input name="phone" value={formData.phone || ""} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className={cls("phone")} placeholder="0712345678" />
                {err("phone")}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Job Opening</label>
                <select name="jobOpeningId" value={formData.jobOpeningId} onChange={(e) => setFormData({ ...formData, jobOpeningId: e.target.value })} className={cls("jobOpeningId")}>
                  <option value="">Select a role...</option>
                  {jobs.filter((j) => isOpen(j.status) || j.id === formData.jobOpeningId).map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
                </select>
                {err("jobOpeningId")}
              </div>
              {!editingId && (
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Starting stage</label>
                  <select name="status" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={cls("status")}>
                    {NEW_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  {err("status")}
                </div>
              )}
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setIsFormOpen(false)} disabled={isSubmitting} className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm">Cancel</button>
              <button onClick={handleSave} disabled={isSubmitting} className="flex-1 px-4 py-2.5 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm disabled:opacity-50">{isSubmitting ? "Saving..." : "Save"}</button>
            </div>
          </div>
        </div>
      )}

      {hiring && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-label="Hire applicant" className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-black text-slate-800">Hire {hiring.firstName} {hiring.lastName}</h2>
            <p className="text-xs text-slate-500 mb-4">Marks the applicant Hired, opens an onboarding checklist and (optionally) adds them to the Employees directory.</p>
            {formError && <p className="text-sm font-bold text-red-600 bg-red-50 rounded-xl px-3 py-2 mb-3">{formError}</p>}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Start date</label>
                  <input name="startDate" type="date" value={hireForm.startDate} onChange={(e) => setHireForm({ ...hireForm, startDate: e.target.value })} className={cls("startDate")} />
                  {err("startDate")}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Department</label>
                  <select name="department" value={hireForm.department} onChange={(e) => setHireForm({ ...hireForm, department: e.target.value })} className={cls("department")}>
                    {DEPARTMENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  {err("department")}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Job title</label>
                <input name="jobTitle" value={hireForm.jobTitle} onChange={(e) => setHireForm({ ...hireForm, jobTitle: e.target.value })} className={cls("jobTitle")} />
                {err("jobTitle")}
              </div>
              <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
                <input name="createStaff" type="checkbox" checked={hireForm.createStaff} onChange={(e) => setHireForm({ ...hireForm, createStaff: e.target.checked })} />
                Create staff record now (Employees directory)
              </label>
              {hireForm.createStaff && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Staff number</label>
                    <input name="employeeNumber" value={hireForm.employeeNumber} onChange={(e) => setHireForm({ ...hireForm, employeeNumber: e.target.value })} className={cls("employeeNumber")} />
                    {err("employeeNumber")}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Gender</label>
                    <select name="gender" value={hireForm.gender} onChange={(e) => setHireForm({ ...hireForm, gender: e.target.value })} className={cls("gender")}>
                      <option value="">Not set</option>
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                    </select>
                    {err("gender")}
                  </div>
                  <p className="col-span-2 text-[11px] text-slate-500">Login email: {hiring.email}{hiring.phone ? ` · phone ${hiring.phone}` : ""}. Grant login access later in Administration &gt; Users.</p>
                  {(fieldErrors.email || fieldErrors.phone) && <p className="col-span-2 text-xs text-red-600">{fieldErrors.email || fieldErrors.phone} Edit the applicant to fix it.</p>}
                </div>
              )}
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setHiring(null)} disabled={isSubmitting} className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm">Cancel</button>
              <button onClick={confirmHire} disabled={isSubmitting} className="flex-1 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm disabled:opacity-50">{isSubmitting ? "Saving..." : "Confirm hire"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
