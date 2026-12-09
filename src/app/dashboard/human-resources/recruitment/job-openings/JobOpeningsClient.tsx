"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Users, MapPin, Clock, ArrowRight, Activity, Plus, X, Trash2, Edit } from "lucide-react";
import { createJobOpening, updateJobOpening, deleteJobOpening, type JobInput } from "@/app/actions/hr/recruitment";

type Job = {
  id: string;
  title: string;
  department: string | null;
  type: string;
  location: string;
  status: string;
  createdAt: Date | string;
  applicants: { id: string; status: string }[];
  createdByName?: string | null;
};

const DEPARTMENTS = [
  ["ACADEMICS", "Academics"],
  ["ADMINISTRATION", "Administration"],
  ["TRANSPORT", "Transport"],
  ["KITCHEN", "Kitchen"],
  ["SUPPORT", "Support"],
];
const STATUS_LABEL: Record<string, string> = { Active: "Open", Open: "Open", Draft: "Draft", Closed: "Closed" };
const isOpen = (s: string) => s === "Active" || s === "Open";
const EMPTY: JobInput = { title: "", department: "ACADEMICS", type: "Full-Time", location: "", status: "Active" };

const deptLabel = (d: string | null) => DEPARTMENTS.find(([v]) => v === d)?.[1] ?? "—";

export default function JobOpeningsClient({ initialJobOpenings, openNew }: { initialJobOpenings: Job[]; openNew?: boolean }) {
  const router = useRouter();
  const [jobs, setJobs] = useState<Job[]>(initialJobOpenings);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState<JobInput>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState("All");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (openNew) handleOpenModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNew]);

  const daysOpen = (j: Job) => (isOpen(j.status) ? Math.max(0, Math.floor((Date.now() - new Date(j.createdAt).getTime()) / 86400000)) : 0);

  const pipeline = (applicants: Job["applicants"]) => {
    if (!applicants.length) return 0;
    if (applicants.some((a) => a.status === "Hired")) return 100;
    if (applicants.some((a) => a.status === "Offered")) return 80;
    if (applicants.some((a) => a.status === "Interview" || a.status === "Interviewing")) return 50;
    if (applicants.some((a) => a.status === "Shortlisted" || a.status === "Reviewing")) return 35;
    return 20;
  };

  const openJobs = useMemo(() => jobs.filter((j) => isOpen(j.status)), [jobs]);
  const totalApplicants = useMemo(() => jobs.reduce((sum, j) => sum + j.applicants.length, 0), [jobs]);
  const avgDaysOpen = useMemo(() => (openJobs.length ? Math.round(openJobs.reduce((s, j) => s + daysOpen(j), 0) / openJobs.length) : 0), [openJobs]);
  const visible = jobs.filter((j) => statusFilter === "All" || (STATUS_LABEL[j.status] ?? j.status) === statusFilter);

  function handleOpenModal(job?: Job) {
    setFieldErrors({});
    setFormError("");
    if (job) {
      setEditingJob(job);
      setFormData({ title: job.title, department: job.department || "ACADEMICS", type: job.type, location: job.location, status: job.status === "Open" ? "Active" : job.status });
    } else {
      setEditingJob(null);
      setFormData(EMPTY);
    }
    setIsModalOpen(true);
  }

  const handleCloseModal = () => {
    if (isSaving) return;
    setIsModalOpen(false);
    setEditingJob(null);
    if (openNew) router.replace("/dashboard/human-resources/recruitment/job-openings");
  };

  const handleSave = async () => {
    const fe: Record<string, string> = {};
    if (!formData.title.trim()) fe.title = "Job title is required.";
    if (!formData.location.trim()) fe.location = "Location is required.";
    setFieldErrors(fe);
    if (Object.keys(fe).length) return;
    setIsSaving(true);
    setFormError("");
    const res = editingJob ? await updateJobOpening(editingJob.id, formData) : await createJobOpening(formData);
    setIsSaving(false);
    if (!res.success) {
      setFieldErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    const row = res.data as unknown as Job;
    setJobs((prev) => (editingJob ? prev.map((j) => (j.id === editingJob.id ? { ...j, ...row } : j)) : [row, ...prev]));
    setNotice({ ok: true, text: res.message });
    setIsModalOpen(false);
    setEditingJob(null);
    window.dispatchEvent(new Event("recruitment:changed"));
    if (openNew) router.replace("/dashboard/human-resources/recruitment/job-openings");
  };

  const handleDelete = async (job: Job) => {
    if (!confirm(`Delete the posting "${job.title}"?`)) return;
    const res = await deleteJobOpening(job.id);
    if (!res.success) return setNotice({ ok: false, text: res.error });
    setJobs((prev) => prev.filter((j) => j.id !== job.id));
    setNotice({ ok: true, text: res.message });
    window.dispatchEvent(new Event("recruitment:changed"));
  };

  const input = (k: string) =>
    `w-full px-4 py-2 rounded-xl border ${fieldErrors[k] ? "border-red-400" : "border-slate-200"} focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500`;
  const err = (k: string) => (fieldErrors[k] ? <p className="text-xs text-red-600 mt-1">{fieldErrors[k]}</p> : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-xl font-black text-slate-800">Job Postings Manager</h2>
        <div className="flex gap-2">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700">
            {["All", "Open", "Draft", "Closed"].map((s) => <option key={s} value={s}>{s === "All" ? "All statuses" : s}</option>)}
          </select>
          <button onClick={() => handleOpenModal()} className="flex items-center gap-2 px-4 py-2.5 bg-secondary-500 hover:bg-secondary-600 text-white rounded-xl font-bold text-sm transition-all shadow-sm">
            <Plus className="w-4 h-4" />
            New Job Posting
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className={`flex justify-between items-center px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Stat icon={<Briefcase className="w-8 h-8" />} tone="bg-emerald-50 text-emerald-600" label="Open Positions" value={openJobs.length} />
        <Stat icon={<Users className="w-8 h-8" />} tone="bg-primary-50 text-primary-600" label="Total Applicants" value={totalApplicants} />
        <Stat icon={<Activity className="w-8 h-8" />} tone="bg-secondary-50 text-secondary-600" label="Avg Time Open" value={<>{avgDaysOpen} <span className="text-lg text-slate-500 font-bold">days</span></>} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {visible.map((job) => (
          <div key={job.id} data-job={job.title} className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6 hover:shadow-xl transition-all duration-300">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-4">
                <div className={`p-3 rounded-2xl ${isOpen(job.status) ? "bg-emerald-50 text-emerald-600" : job.status === "Draft" ? "bg-amber-50 text-amber-600" : "bg-slate-100 text-slate-500"}`}>
                  <Briefcase className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-800">{job.title}</h3>
                  <p className="text-sm font-bold text-slate-500">{deptLabel(job.department)}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => handleOpenModal(job)} aria-label={`Edit ${job.title}`} className="p-2 text-slate-400 hover:text-primary-900 bg-slate-50 hover:bg-primary-50 rounded-xl transition-colors">
                  <Edit className="w-4 h-4" />
                </button>
                <button onClick={() => handleDelete(job)} aria-label={`Delete ${job.title}`} className="p-2 text-slate-400 hover:text-red-600 bg-slate-50 hover:bg-red-50 rounded-xl transition-colors">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-6">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600"><Clock className="w-4 h-4 text-slate-400" />{job.type}</div>
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600"><MapPin className="w-4 h-4 text-slate-400" />{job.location}</div>
            </div>

            <div className="flex items-center gap-6 mb-6 p-4 bg-slate-50/50 rounded-2xl">
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Status</p>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${isOpen(job.status) ? "bg-emerald-100 text-emerald-800" : job.status === "Draft" ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-800"}`}>
                  {STATUS_LABEL[job.status] ?? job.status}
                </span>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Days Open</p>
                <p className="text-sm font-bold text-slate-700">{daysOpen(job)}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Pipeline</p>
                <div className="flex items-center gap-2">
                  <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div className={`h-full ${isOpen(job.status) ? "bg-emerald-500" : "bg-slate-400"}`} style={{ width: `${pipeline(job.applicants)}%` }} />
                  </div>
                  <span className="text-xs font-bold text-slate-600">{pipeline(job.applicants)}%</span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-600">
                <span className="flex items-center gap-2"><Users className="w-4 h-4 text-slate-400" />{job.applicants.length} Applicants</span>
                {job.createdByName && <span className="block text-[11px] font-medium text-slate-400 mt-1">Added by {job.createdByName}</span>}
              </div>
              <Link href={`/dashboard/human-resources/recruitment/applicants?job=${job.id}`} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white text-sm font-bold rounded-xl transition-colors shadow-sm shadow-primary-900/20">
                Manage Pipeline
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="col-span-1 md:col-span-2 py-12 text-center text-slate-500 font-medium">
            {jobs.length === 0 ? 'No job openings yet. Click "New Job Posting" to create one.' : "No postings with this status."}
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden" role="dialog" aria-label={editingJob ? "Edit Job Posting" : "New Job Posting"}>
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-xl font-black text-slate-800">{editingJob ? "Edit Job Posting" : "New Job Posting"}</h2>
              <button onClick={handleCloseModal} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-50"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              {formError && <p className="text-sm font-bold text-red-600 bg-red-50 rounded-xl px-3 py-2">{formError}</p>}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Job Title</label>
                <input name="title" type="text" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} className={input("title")} placeholder="e.g. Senior Mathematics Teacher" />
                {err("title")}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Department</label>
                <select name="department" value={formData.department} onChange={(e) => setFormData({ ...formData, department: e.target.value })} className={input("department")}>
                  {DEPARTMENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                {err("department")}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Type</label>
                  <select name="type" value={formData.type} onChange={(e) => setFormData({ ...formData, type: e.target.value })} className={input("type")}>
                    {["Full-Time", "Part-Time", "Contract", "Internship"].map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  {err("type")}
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Status</label>
                  <select name="status" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={input("status")}>
                    <option value="Active">Open</option>
                    <option value="Draft">Draft</option>
                    <option value="Closed">Closed</option>
                  </select>
                  {err("status")}
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Location</label>
                <input name="location" type="text" value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} className={input("location")} placeholder="e.g. Main Campus" />
                {err("location")}
              </div>
            </div>
            <div className="p-6 border-t border-slate-100 flex justify-end gap-3 bg-slate-50/50">
              <button onClick={handleCloseModal} disabled={isSaving} className="px-4 py-2 text-sm font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-50">Cancel</button>
              <button onClick={handleSave} disabled={isSaving} className="px-4 py-2 text-sm font-bold text-white bg-primary-600 hover:bg-primary-700 rounded-xl transition-colors shadow-sm disabled:opacity-50">
                {isSaving ? "Saving..." : editingJob ? "Save Changes" : "Create Job"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ icon, tone, label, value }: { icon: React.ReactNode; tone: string; label: string; value: React.ReactNode }) {
  return (
    <div className="bg-white/80 backdrop-blur-xl border border-white/60 rounded-3xl p-6 shadow-sm flex items-center gap-4">
      <div className={`p-4 rounded-2xl ${tone}`}>{icon}</div>
      <div>
        <p className="text-sm font-bold text-slate-400 uppercase tracking-wider">{label}</p>
        <p className="text-3xl font-black text-slate-800">{value}</p>
      </div>
    </div>
  );
}
