"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { UserPlus, Plus, ShieldCheck, FileText, CheckCircle2, ChevronRight, Laptop, X, Trash2, Check, Users } from "lucide-react";
import {
  createOnboarding, toggleOnboardingStep, removeOnboarding, createStaffFromOnboarding, type OnboardingView,
} from "@/app/actions/hr/recruitment";

type Hired = { id: string; firstName: string; lastName: string; email: string; jobOpening: { title: string; department: string | null } };

const DEPARTMENTS = [
  ["ACADEMICS", "Academics"], ["ADMINISTRATION", "Administration"], ["TRANSPORT", "Transport"], ["KITCHEN", "Kitchen"], ["SUPPORT", "Support"],
];
const deptLabel = (d: string) => DEPARTMENTS.find(([v]) => v === d.toUpperCase())?.[1] ?? d;

const getIcon = (name: string) => ({ CheckCircle2, FileText, ShieldCheck, Laptop, Users } as Record<string, typeof CheckCircle2>)[name] ?? CheckCircle2;

export default function OnboardingClient({
  initialHires, hiredWithoutOnboarding, nextEmployeeNumber,
}: { initialHires: OnboardingView[]; hiredWithoutOnboarding: Hired[]; nextEmployeeNumber: string }) {
  const [hires, setHires] = useState<OnboardingView[]>(initialHires);
  const [pendingHired, setPendingHired] = useState<Hired[]>(hiredWithoutOnboarding);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [managingId, setManagingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ applicantId: "", role: "", department: "ACADEMICS", startDate: "" });
  const [staffForm, setStaffForm] = useState({ employeeNumber: nextEmployeeNumber, email: "", phone: "", gender: "" });

  const pendingDocs = useMemo(() => hires.filter((h) => h.steps.some((s) => s.name === "Documents" && !s.completed)).length, [hires]);
  const awaitingChecks = useMemo(() => hires.filter((h) => h.steps.some((s) => s.name === "Background Check" && !s.completed)).length, [hires]);
  const readyToStart = useMemo(() => hires.filter((h) => h.progress === 100).length, [hires]);

  const changed = () => window.dispatchEvent(new Event("recruitment:changed"));
  const replace = (row: OnboardingView) => setHires((prev) => prev.map((h) => (h.id === row.id ? row : h)));
  const managing = hires.find((h) => h.id === managingId);

  const openAdd = () => {
    setFieldErrors({});
    setFormError("");
    const first = pendingHired[0];
    setAddForm({
      applicantId: first?.id ?? "",
      role: first?.jobOpening.title ?? "",
      department: first?.jobOpening.department ?? "ACADEMICS",
      startDate: new Date().toISOString().slice(0, 10),
    });
    setIsAddOpen(true);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    const res = await createOnboarding(addForm);
    setBusy(false);
    if (!res.success) {
      setFieldErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    setHires((prev) => [res.data, ...prev]);
    setPendingHired((prev) => prev.filter((a) => a.id !== addForm.applicantId));
    setNotice({ ok: true, text: res.message });
    setIsAddOpen(false);
    changed();
  };

  const toggleStep = async (hireId: string, idx: number) => {
    setBusy(true);
    const res = await toggleOnboardingStep(hireId, idx);
    setBusy(false);
    if (!res.success) return setNotice({ ok: false, text: res.error });
    replace(res.data);
    setNotice({ ok: true, text: res.message });
    changed();
  };

  const remove = async (h: OnboardingView) => {
    if (!confirm(`Remove the onboarding checklist for ${h.name}? The applicant stays Hired and any staff record is kept.`)) return;
    setBusy(true);
    const res = await removeOnboarding(h.id);
    setBusy(false);
    if (!res.success) return setNotice({ ok: false, text: res.error });
    setHires((prev) => prev.filter((x) => x.id !== h.id));
    if (h.applicantId) {
      // The applicant is still Hired, so they can get a new checklist.
      const [firstName, ...rest] = h.name.split(" ");
      const back: Hired = { id: h.applicantId, firstName, lastName: rest.join(" "), email: h.email || "", jobOpening: { title: h.role, department: h.department } };
      setPendingHired((prev) => (prev.some((a) => a.id === back.id) ? prev : [...prev, back]));
    }
    setManagingId(null);
    setNotice({ ok: true, text: res.message });
    changed();
  };

  const openManage = (h: OnboardingView) => {
    setFieldErrors({});
    setFormError("");
    setStaffForm((f) => ({ ...f, email: h.email || "", phone: "", gender: "" }));
    setManagingId(h.id);
  };

  const createStaff = async () => {
    if (!managing) return;
    setBusy(true);
    setFormError("");
    const res = await createStaffFromOnboarding(managing.id, staffForm);
    setBusy(false);
    if (!res.success) {
      setFieldErrors(res.fieldErrors ?? {});
      setFormError(res.error);
      return;
    }
    replace(res.data);
    const n = /^EMP(\d+)$/.exec(staffForm.employeeNumber);
    if (n) setStaffForm((f) => ({ ...f, employeeNumber: `EMP${Number(n[1]) + 1}` }));
    setNotice({ ok: true, text: res.message });
  };

  const cls = (k: string) => `w-full px-4 py-2 border ${fieldErrors[k] ? "border-red-400" : "border-slate-200"} rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500`;
  const err = (k: string) => (fieldErrors[k] ? <p className="text-xs text-red-600 mt-1">{fieldErrors[k]}</p> : null);

  return (
    <div className="space-y-6 relative">
      <div className="flex flex-wrap justify-between items-center gap-3 bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4">
        <h2 className="text-lg font-black text-slate-800 ml-2">Onboarding Pipelines</h2>
        <button onClick={openAdd} disabled={!pendingHired.length} title={pendingHired.length ? "" : "Hire an applicant from the Applicants board to start onboarding"} className="inline-flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm shadow-md shadow-primary-900/20 disabled:opacity-50">
          <Plus className="w-4 h-4" />
          New Hire Flow
        </button>
      </div>

      {notice && (
        <div role="status" className={`flex justify-between items-center px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          [pendingDocs, "Pending Docs", <FileText key="f" className="w-6 h-6" />, "bg-amber-50 text-amber-600"],
          [awaitingChecks, "Awaiting Checks", <ShieldCheck key="s" className="w-6 h-6" />, "bg-blue-50 text-blue-600"],
          [readyToStart, "Ready to Start", <UserPlus key="u" className="w-6 h-6" />, "bg-emerald-50 text-emerald-600"],
        ].map(([v, label, icon, tone]) => (
          <div key={label as string} className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6 text-center">
            <div className={`inline-flex p-3 rounded-2xl mb-3 ${tone}`}>{icon}</div>
            <h3 className="text-2xl font-black text-slate-800">{v}</h3>
            <p className="text-sm font-bold text-slate-500 uppercase tracking-wider">{label}</p>
          </div>
        ))}
      </div>

      <div className="space-y-4">
        {hires.map((hire) => (
          <div key={hire.id} data-hire={hire.name} className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="md:w-1/4">
              <h4 className="text-lg font-black text-slate-800">{hire.name}</h4>
              <p className="text-sm font-bold text-primary-600">{hire.role}</p>
              <p className="text-xs font-medium text-slate-500 mt-1">{deptLabel(hire.department)} · Starts {new Date(hire.startDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
              <p className="text-[11px] font-bold mt-1">
                {hire.staffId ? <Link href="/dashboard/human-resources/employees/directory" className="text-emerald-700 underline">Staff record created</Link> : <span className="text-amber-600">No staff record yet</span>}
              </p>
            </div>
            <div className="md:w-2/4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Progress</span>
                <span className="text-xs font-black text-slate-700">{hire.progress}%</span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-4">
                <div className={`h-full transition-all duration-500 ${hire.progress === 100 ? "bg-emerald-500" : "bg-primary-500"}`} style={{ width: `${hire.progress}%` }} />
              </div>
              <div className="flex items-center justify-between">
                {hire.steps.map((step, j) => {
                  const StepIcon = getIcon(step.icon);
                  return (
                    <div key={j} className="flex flex-col items-center gap-2 px-1">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 ${step.completed ? "bg-emerald-500 border-emerald-500 text-white" : "bg-white border-slate-200 text-slate-400"}`}>
                        <StepIcon className="w-4 h-4" />
                      </div>
                      <span className={`text-[10px] font-bold text-center ${step.completed ? "text-slate-800" : "text-slate-400"}`}>{step.name}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="md:w-1/4 flex justify-end">
              <button onClick={() => openManage(hire)} className="flex items-center gap-2 px-5 py-2.5 bg-primary-900 hover:bg-primary-800 text-white text-sm font-bold rounded-xl shadow-sm">
                Manage
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
        {hires.length === 0 && (
          <div className="text-center py-12 text-slate-500 font-medium bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm">
            No onboarding in progress. Hire an applicant from the <Link href="/dashboard/human-resources/recruitment/applicants" className="font-bold text-primary-700 underline">Applicants</Link> board to start a checklist.
          </div>
        )}
        {pendingHired.length > 0 && (
          <p className="text-sm text-amber-700">{pendingHired.length} hired applicant(s) have no onboarding checklist yet. Use &quot;New Hire Flow&quot; to open one.</p>
        )}
      </div>

      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <form noValidate onSubmit={handleAdd} role="dialog" aria-label="New Hire Flow" className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-xl font-black text-slate-800">New Hire Flow</h3>
              <button type="button" onClick={() => setIsAddOpen(false)} className="text-slate-400 hover:text-slate-600"><X className="w-6 h-6" /></button>
            </div>
            {formError && <p className="text-sm font-bold text-red-600 bg-red-50 rounded-xl px-3 py-2">{formError}</p>}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Hired applicant</label>
              <select name="applicantId" value={addForm.applicantId} onChange={(e) => {
                const a = pendingHired.find((x) => x.id === e.target.value);
                setAddForm({ ...addForm, applicantId: e.target.value, role: a?.jobOpening.title ?? addForm.role, department: a?.jobOpening.department ?? addForm.department });
              }} className={cls("applicantId")}>
                <option value="">Select...</option>
                {pendingHired.map((a) => <option key={a.id} value={a.id}>{a.firstName} {a.lastName} — {a.jobOpening.title}</option>)}
              </select>
              {err("applicantId")}
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Role</label>
              <input name="role" value={addForm.role} onChange={(e) => setAddForm({ ...addForm, role: e.target.value })} className={cls("role")} />
              {err("role")}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Department</label>
                <select name="department" value={addForm.department} onChange={(e) => setAddForm({ ...addForm, department: e.target.value })} className={cls("department")}>
                  {DEPARTMENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                {err("department")}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Start date</label>
                <input name="startDate" type="date" value={addForm.startDate} onChange={(e) => setAddForm({ ...addForm, startDate: e.target.value })} className={cls("startDate")} />
                {err("startDate")}
              </div>
            </div>
            <div className="pt-2 flex gap-3">
              <button type="button" onClick={() => setIsAddOpen(false)} className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">Cancel</button>
              <button type="submit" disabled={busy} className="flex-1 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white font-bold rounded-xl disabled:opacity-50">{busy ? "Saving..." : "Create Flow"}</button>
            </div>
          </form>
        </div>
      )}

      {managing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div role="dialog" aria-label="Manage onboarding" className="bg-white rounded-3xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-6">
              <div>
                <h3 className="text-xl font-black text-slate-800">Manage Onboarding</h3>
                <p className="text-sm font-medium text-slate-500 mt-1">{managing.name} • {managing.role} • {managing.progress}%</p>
              </div>
              <button onClick={() => setManagingId(null)} className="text-slate-400 hover:text-slate-600"><X className="w-6 h-6" /></button>
            </div>
            <div className="space-y-3 mb-6">
              {managing.steps.map((step, idx) => {
                const StepIcon = getIcon(step.icon);
                return (
                  <button key={idx} type="button" disabled={busy} onClick={() => toggleStep(managing.id, idx)} data-step={step.name}
                    className="w-full flex items-center justify-between p-3 border border-slate-100 rounded-xl hover:bg-slate-50 disabled:opacity-60">
                    <span className="flex items-center gap-3">
                      <span className={`p-2 rounded-lg ${step.completed ? "bg-emerald-50 text-emerald-600" : "bg-slate-50 text-slate-400"}`}><StepIcon className="w-4 h-4" /></span>
                      <span className={`font-bold text-sm ${step.completed ? "text-slate-800" : "text-slate-500"}`}>{step.name}</span>
                    </span>
                    <span className={`w-6 h-6 rounded-md border-2 flex items-center justify-center ${step.completed ? "bg-emerald-500 border-emerald-500 text-white" : "border-slate-300"}`}>
                      {step.completed && <Check className="w-4 h-4" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {!managing.staffId && (
              <div className="border border-amber-200 bg-amber-50/50 rounded-2xl p-4 mb-6 space-y-3">
                <p className="text-sm font-bold text-slate-700">Create staff record</p>
                {formError && <p className="text-sm font-bold text-red-600">{formError}</p>}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Staff number</label>
                    <input name="employeeNumber" value={staffForm.employeeNumber} onChange={(e) => setStaffForm({ ...staffForm, employeeNumber: e.target.value })} className={cls("employeeNumber")} />
                    {err("employeeNumber")}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Gender</label>
                    <select name="gender" value={staffForm.gender} onChange={(e) => setStaffForm({ ...staffForm, gender: e.target.value })} className={cls("gender")}>
                      <option value="">Not set</option><option value="MALE">Male</option><option value="FEMALE">Female</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Email</label>
                    <input name="email" type="email" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className={cls("email")} />
                    {err("email")}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Phone</label>
                    <input name="phone" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className={cls("phone")} />
                    {err("phone")}
                  </div>
                </div>
                <button type="button" disabled={busy} onClick={createStaff} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl disabled:opacity-50">{busy ? "Saving..." : "Create staff record"}</button>
              </div>
            )}

            <div className="flex justify-between items-center pt-4 border-t border-slate-100">
              <button type="button" disabled={busy} onClick={() => remove(managing)} className="flex items-center gap-2 px-4 py-2 text-red-600 hover:bg-red-50 font-bold text-sm rounded-xl">
                <Trash2 className="w-4 h-4" /> Remove checklist
              </button>
              {managing.staffId && (
                <Link href="/dashboard/human-resources/employees/directory" className="px-4 py-2 bg-primary-900 text-white font-bold text-sm rounded-xl">Open in Employees</Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
