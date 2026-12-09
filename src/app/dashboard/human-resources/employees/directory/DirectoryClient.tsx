/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Users, Mail, Phone, ShieldCheck, UserPlus, FileText, Plus, X, Edit, Trash2, CheckCircle2, AlertCircle } from "lucide-react";
import { createStaff, updateStaff, deleteStaff } from "./actions";

type Structure = { id: string; name: string; grade: string };

const DEPTS = [
  ["ACADEMICS", "Academics"],
  ["ADMINISTRATION", "Administration"],
  ["TRANSPORT", "Transport"],
  ["KITCHEN", "Kitchen"],
  ["SUPPORT", "Support"],
] as const;

const emptyForm = {
  firstName: "", lastName: "", email: "", phone: "", jobTitle: "", department: "ACADEMICS",
  employeeNumber: "", status: "ACTIVE", gender: "", hireDate: "", endDate: "", salaryStructureId: "", basicSalary: "",
};

const toInputDate = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-");

function suggestNumber(employees: any[]) {
  let max = 0;
  let prefix = "STF-";
  for (const e of employees) {
    const m = /^(.*?)(\d+)$/.exec(e.employeeNumber || "");
    if (m && Number(m[2]) >= max) { max = Number(m[2]); prefix = m[1]; }
  }
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

export default function DirectoryClient({ initialStaff, structures }: { initialStaff: any[]; structures: Structure[] }) {
  const [employees, setEmployees] = useState<any[]>(initialStaff);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("All Departments");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");
  const [currentStaff, setCurrentStaff] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [formData, setFormData] = useState({ ...emptyForm });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const openAddModal = React.useCallback(() => {
    setModalMode("add");
    setCurrentStaff(null);
    setFormData({ ...emptyForm, employeeNumber: suggestNumber(employees), hireDate: new Date().toISOString().slice(0, 10) });
    setFieldErrors({});
    setFormError("");
    setIsModalOpen(true);
  }, [employees]);

  React.useEffect(() => {
    const handleOpenModal = () => openAddModal();
    window.addEventListener("open_add_employee_modal", handleOpenModal);
    if (window.location.search.includes("add=true")) {
      handleOpenModal();
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    return () => window.removeEventListener("open_add_employee_modal", handleOpenModal);
  }, [openAddModal]);

  const openEditModal = (staff: any) => {
    setModalMode("edit");
    setCurrentStaff(staff);
    setFormData({
      firstName: staff.firstName,
      lastName: staff.lastName,
      email: staff.user?.email || "",
      phone: staff.user?.phoneNumber || "",
      jobTitle: staff.jobTitle,
      department: staff.department,
      employeeNumber: staff.employeeNumber,
      status: staff.status,
      gender: (staff.gender || "").toUpperCase(),
      hireDate: toInputDate(staff.hireDate),
      endDate: toInputDate(staff.endDate),
      salaryStructureId: staff.salaryStructureId || "",
      basicSalary: staff.basicSalary != null ? String(staff.basicSalary) : "",
    });
    setFieldErrors({});
    setFormError("");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFieldErrors({});
    setFormError("");
    try {
      const res = modalMode === "add" ? await createStaff(formData) : await updateStaff(currentStaff.id, formData);
      if (res.success && res.data) {
        const row = JSON.parse(JSON.stringify(res.data));
        setEmployees((prev) =>
          modalMode === "add" ? [...prev, row].sort((a, b) => a.firstName.localeCompare(b.firstName)) : prev.map((emp) => (emp.id === row.id ? row : emp)),
        );
        setIsModalOpen(false);
        setNotice({ type: "ok", text: res.message });
      } else if (!res.success) {
        setFieldErrors((res as any).fieldErrors || {});
        setFormError(res.error);
      }
    } catch {
      setFormError("Could not reach the server. Please try again.");
    }
    setIsSubmitting(false);
  };

  const handleDelete = async (emp: any) => {
    if (!confirm(`Delete ${emp.firstName} ${emp.lastName}? Staff with payroll, teaching or other history will be marked TERMINATED instead.`)) return;
    setBusyId(emp.id);
    try {
      const res = await deleteStaff(emp.id);
      if (res.success) {
        if (res.deactivated && res.data) {
          const row = JSON.parse(JSON.stringify(res.data));
          setEmployees((prev) => prev.map((x) => (x.id === emp.id ? row : x)));
        } else {
          setEmployees((prev) => prev.filter((x) => x.id !== emp.id));
        }
        setNotice({ type: "ok", text: res.message });
      } else {
        setNotice({ type: "err", text: res.error });
      }
    } catch {
      setNotice({ type: "err", text: "Could not reach the server. Please try again." });
    }
    setBusyId(null);
  };

  const filteredEmployees = useMemo(
    () =>
      employees.filter((emp) => {
        const q = search.toLowerCase();
        const matchesSearch =
          `${emp.firstName} ${emp.lastName}`.toLowerCase().includes(q) ||
          emp.jobTitle.toLowerCase().includes(q) ||
          emp.employeeNumber.toLowerCase().includes(q) ||
          (emp.user?.email || "").toLowerCase().includes(q);
        const matchesDept = deptFilter === "All Departments" || emp.department === deptFilter;
        const matchesStatus = statusFilter === "ALL" || emp.status === statusFilter;
        return matchesSearch && matchesDept && matchesStatus;
      }),
    [employees, search, deptFilter, statusFilter],
  );

  const activeCount = employees.filter((e) => e.status === "ACTIVE").length;
  const leaveCount = employees.filter((e) => e.status === "ON_LEAVE").length;
  const in30 = Date.now() + 30 * 86400000;
  const expiringCount = employees.filter((e) => e.status === "ACTIVE" && e.endDate && new Date(e.endDate).getTime() <= in30).length;

  const input = (name: keyof typeof emptyForm, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <>
      <input
        name={name}
        value={formData[name]}
        onChange={(e) => setFormData({ ...formData, [name]: e.target.value })}
        className={`w-full px-4 py-2 bg-slate-50 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900 disabled:opacity-50 ${fieldErrors[name] ? "border-red-400" : "border-slate-200"}`}
        {...props}
      />
      {fieldErrors[name] && <p className="text-xs text-red-600 mt-1">{fieldErrors[name]}</p>}
    </>
  );

  return (
    <div className="space-y-6">
      {notice && (
        <div className={`flex items-start gap-2 p-4 rounded-2xl text-sm font-bold ${notice.type === "ok" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
          {notice.type === "ok" ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
          <span className="flex-1" data-testid="directory-notice">{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6">
        {[
          { label: "Total Staff", value: employees.length, icon: Users, cls: "bg-primary-50 text-primary-600" },
          { label: "Active", value: activeCount, icon: ShieldCheck, cls: "bg-emerald-50 text-emerald-600" },
          { label: "On Leave", value: leaveCount, icon: UserPlus, cls: "bg-amber-50 text-amber-600" },
          { label: "Contracts ending in 30 days", value: expiringCount, icon: FileText, cls: "bg-blue-50 text-blue-600" },
        ].map((c) => (
          <div key={c.label} className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
            <div className={`p-3 rounded-2xl ${c.cls}`}><c.icon className="w-6 h-6" /></div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{c.label}</p>
              <p className="text-2xl font-black text-slate-800">{c.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4 flex flex-col md:flex-row justify-between items-center gap-4">
        <input
          type="text"
          placeholder="Search by name, role, staff number or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full md:w-80 px-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
        />
        <div className="flex flex-wrap gap-2">
          <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm cursor-pointer">
            <option value="All Departments">All Departments</option>
            {DEPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm cursor-pointer">
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="ON_LEAVE">On Leave</option>
            <option value="RESIGNED">Resigned</option>
            <option value="TERMINATED">Terminated</option>
          </select>
          <button onClick={openAddModal} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm">
            <Plus className="w-4 h-4" />
            Add Staff
          </button>
        </div>
      </div>

      {filteredEmployees.length === 0 && (
        <div className="bg-white/80 rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm font-bold text-slate-500">
          {employees.length === 0 ? "No staff yet. Click Add Staff to create the first record." : "No staff match your search or filters."}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {filteredEmployees.map((emp) => (
          <div key={emp.id} data-staff-id={emp.id} className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6 hover:shadow-xl transition-all duration-300 group">
            <div className="flex justify-between items-start mb-4">
              <div className="flex gap-4">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 font-black text-lg shrink-0 group-hover:bg-primary-50 group-hover:text-primary-600 transition-colors">
                  {(emp.firstName[0] || "") + (emp.lastName[0] || "")}
                </div>
                <div>
                  <h3 className="font-black text-lg text-slate-800">{emp.firstName} {emp.lastName}</h3>
                  <p className="text-sm font-bold text-slate-500">{emp.jobTitle}</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-[10px] uppercase tracking-wider font-black text-primary-600 bg-primary-50 px-2 py-0.5 rounded-md">{emp.department}</span>
                    <span className={`text-[10px] uppercase tracking-wider font-black px-2 py-0.5 rounded-md ${emp.status === "ACTIVE" ? "bg-emerald-50 text-emerald-600" : emp.status === "ON_LEAVE" ? "bg-amber-50 text-amber-600" : "bg-red-50 text-red-600"}`}>
                      {emp.status.replace("_", " ")}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex">
                <button onClick={() => openEditModal(emp)} className="text-slate-400 hover:text-primary-900 transition-colors p-1 rounded-lg hover:bg-slate-50" title="Edit">
                  <Edit className="w-5 h-5" />
                </button>
                <button onClick={() => handleDelete(emp)} disabled={busyId === emp.id} className="text-slate-400 hover:text-red-600 transition-colors p-1 rounded-lg hover:bg-slate-50 disabled:opacity-40" title="Delete">
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 py-4 my-4 border-y border-slate-100">
              <div>
                <p className="text-xs font-bold text-slate-400 mb-1">Staff No.</p>
                <p className="text-sm font-bold text-slate-700">{emp.employeeNumber}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-400 mb-1">Email</p>
                <p className="text-sm font-bold text-slate-700 truncate" title={emp.user?.email}>{emp.user?.email || "N/A"}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-400 mb-1">Hired</p>
                <p className="text-sm font-bold text-slate-700">{fmt(emp.hireDate)}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-400 mb-1">Salary structure</p>
                <p className="text-sm font-bold text-slate-700 truncate">{emp.salaryStructure ? `${emp.salaryStructure.name} (${emp.salaryStructure.grade})` : "Not set"}</p>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                {emp.user?.email ? (
                  <a href={`mailto:${emp.user.email}`} className="p-2 bg-slate-50 hover:bg-primary-50 rounded-xl transition-colors" title="Send Email"><Mail className="w-4 h-4 text-slate-500" /></a>
                ) : null}
                {emp.user?.phoneNumber ? (
                  <a href={`tel:${emp.user.phoneNumber}`} className="p-2 bg-slate-50 hover:bg-primary-50 rounded-xl transition-colors" title="Call"><Phone className="w-4 h-4 text-slate-500" /></a>
                ) : null}
              </div>
              <button onClick={() => setProfile(emp)} className="px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white text-sm font-bold rounded-xl transition-colors shadow-sm shadow-primary-900/20">
                View Profile
              </button>
            </div>
          </div>
        ))}
      </div>

      {profile && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setProfile(null)}>
          <div className="bg-white w-full max-w-md h-full overflow-y-auto p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-xl font-black text-slate-800">{profile.firstName} {profile.lastName}</h2>
                <p className="text-sm font-bold text-slate-500">{profile.jobTitle} · {profile.department} · {profile.employeeNumber}</p>
              </div>
              <button onClick={() => setProfile(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <dl className="grid grid-cols-2 gap-3 mt-6 text-sm">
              <dt className="font-bold text-slate-400">Status</dt><dd className="font-bold text-slate-700">{profile.status.replace("_", " ")}</dd>
              <dt className="font-bold text-slate-400">Login email</dt><dd className="font-bold text-slate-700 break-all">{profile.user?.email || "-"}</dd>
              <dt className="font-bold text-slate-400">Phone</dt><dd className="font-bold text-slate-700">{profile.user?.phoneNumber || "-"}</dd>
              <dt className="font-bold text-slate-400">Gender</dt><dd className="font-bold text-slate-700">{profile.gender || "-"}</dd>
              <dt className="font-bold text-slate-400">Hired</dt><dd className="font-bold text-slate-700">{fmt(profile.hireDate)}</dd>
              <dt className="font-bold text-slate-400">Contract ends</dt><dd className="font-bold text-slate-700">{profile.endDate ? fmt(profile.endDate) : "Permanent"}</dd>
              <dt className="font-bold text-slate-400">Salary structure</dt><dd className="font-bold text-slate-700">{profile.salaryStructure ? `${profile.salaryStructure.name} (${profile.salaryStructure.grade})` : "Not set"}</dd>
            </dl>
            <h3 className="mt-6 mb-2 text-xs font-black uppercase tracking-wider text-slate-400">Linked records</h3>
            <ul className="space-y-2 text-sm">
              <li className="flex justify-between"><span className="text-slate-600">Class teacher of</span><span className="font-bold text-slate-800">{profile.streams?.length ? profile.streams.map((s: any) => `${s.class?.name ?? ""} ${s.name}`.trim()).join(", ") : "None"}</span></li>
              <li className="flex justify-between"><span className="text-slate-600">Subject allocations</span><Link className="font-bold text-primary-700 hover:underline" href="/dashboard/academics">{profile._count?.allocations ?? 0}</Link></li>
              <li className="flex justify-between"><span className="text-slate-600">Timetable lessons / week</span><span className="font-bold text-slate-800">{profile._count?.timetableSlots ?? 0}</span></li>
              <li className="flex justify-between"><span className="text-slate-600">Payslips</span><Link className="font-bold text-primary-700 hover:underline" href="/dashboard/human-resources/payroll">{profile._count?.payslips ?? 0}</Link></li>
              <li className="flex justify-between"><span className="text-slate-600">Leave requests</span><Link className="font-bold text-primary-700 hover:underline" href="/dashboard/human-resources/attendance-leave">{profile._count?.leaveRequests ?? 0}</Link></li>
              <li className="flex justify-between"><span className="text-slate-600">Appraisals</span><Link className="font-bold text-primary-700 hover:underline" href="/dashboard/human-resources/performance">{profile._count?.appraisals ?? 0}</Link></li>
              <li className="flex justify-between"><span className="text-slate-600">Certifications</span><Link className="font-bold text-primary-700 hover:underline" href="/dashboard/human-resources/employees/documents">{profile._count?.certifications ?? 0}</Link></li>
            </ul>
            <button onClick={() => { const p = profile; setProfile(null); openEditModal(p); }} className="mt-6 w-full px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white text-sm font-bold rounded-xl">
              Edit details
            </button>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-lg shadow-xl relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => setIsModalOpen(false)} className="absolute top-6 right-6 text-slate-400 hover:text-slate-600">
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-xl font-black text-slate-800 mb-6">{modalMode === "add" ? "Add New Staff Member" : "Edit Staff Member"}</h2>
            {formError && <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm font-bold text-red-700" data-testid="form-error">{formError}</div>}
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-500 mb-1">First Name *</label>{input("firstName")}</div>
                <div><label className="block text-xs font-bold text-slate-500 mb-1">Last Name *</label>{input("lastName")}</div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Email {modalMode === "add" ? "*" : ""}</label>
                  {input("email", { type: "email", disabled: modalMode === "edit" })}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Phone</label>
                  {input("phone", { disabled: modalMode === "edit", placeholder: "0712345678" })}
                </div>
              </div>
              {modalMode === "edit" && <p className="text-xs text-slate-500 -mt-2">Email and phone belong to the login account; change them in Administration &gt; Users.</p>}
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-500 mb-1">Job Title *</label>{input("jobTitle")}</div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Department *</label>
                  <select name="department" value={formData.department} onChange={(e) => setFormData({ ...formData, department: e.target.value })} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                    {DEPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  {fieldErrors.department && <p className="text-xs text-red-600 mt-1">{fieldErrors.department}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-500 mb-1">Staff Number *</label>{input("employeeNumber")}</div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Gender</label>
                  <select name="gender" value={formData.gender} onChange={(e) => setFormData({ ...formData, gender: e.target.value })} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                    <option value="">Not specified</option>
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-500 mb-1">Hire Date</label>{input("hireDate", { type: "date" })}</div>
                <div><label className="block text-xs font-bold text-slate-500 mb-1">Contract End Date</label>{input("endDate", { type: "date" })}</div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Salary Structure</label>
                  <select name="salaryStructureId" value={formData.salaryStructureId} onChange={(e) => setFormData({ ...formData, salaryStructureId: e.target.value })} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                    <option value="">{structures.length ? "Not set" : "None defined yet (Payroll)"}</option>
                    {structures.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.grade})</option>)}
                  </select>
                  {fieldErrors.salaryStructureId && <p className="text-xs text-red-600 mt-1">{fieldErrors.salaryStructureId}</p>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Basic Salary (KES / month)</label>
                  {input("basicSalary", { type: "number", min: 0, step: "0.01", placeholder: "Blank = scale minimum" })}
                </div>
                {modalMode === "edit" && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Status</label>
                    <select name="status" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                      <option value="ACTIVE">Active</option>
                      <option value="ON_LEAVE">On Leave</option>
                      <option value="RESIGNED">Resigned</option>
                      <option value="TERMINATED">Terminated</option>
                    </select>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-500 hover:text-slate-700 transition-colors">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="px-6 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50">
                  {isSubmitting ? "Saving..." : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
