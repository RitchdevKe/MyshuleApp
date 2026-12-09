"use client";

import React, { useMemo, useState } from "react";
import { LayoutList, Plus, Edit, Users, Trash2, X, Search } from "lucide-react";
import { createSalaryStructure, updateSalaryStructure, deleteSalaryStructure, assignStaffToStructure } from "./actions";

type Structure = {
  id: string;
  name: string;
  baseRangeMin: number;
  baseRangeMax: number;
  grade: string;
  department: string | null;
  addedBy: string | null;
};
type StaffRow = {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string;
  jobTitle: string;
  department: string;
  salaryStructureId: string | null;
};

const DEPARTMENTS = ["ACADEMICS", "ADMINISTRATION", "TRANSPORT", "KITCHEN", "SUPPORT"];
const kes = (n: number) => "KES " + Math.round(n).toLocaleString();
const input =
  "w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all";
const notify = () => window.dispatchEvent(new Event("payroll:changed"));

export default function SalaryStructuresClient({ initialStructures, initialStaff }: { initialStructures: Structure[]; initialStaff: StaffRow[] }) {
  const [structures, setStructures] = useState(initialStructures);
  const [staff, setStaff] = useState(initialStaff);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", baseRangeMin: "", baseRangeMax: "", grade: "", department: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [assignFor, setAssignFor] = useState<Structure | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [staffQuery, setStaffQuery] = useState("");

  const countFor = (id: string) => staff.filter((s) => s.salaryStructureId === id).length;
  const unassigned = staff.filter((s) => !s.salaryStructureId).length;

  const openModal = (s?: Structure) => {
    setErrors({});
    setEditingId(s?.id ?? null);
    setForm(
      s
        ? { name: s.name, baseRangeMin: String(s.baseRangeMin), baseRangeMax: String(s.baseRangeMax), grade: s.grade, department: s.department ?? "" }
        : { name: "", baseRangeMin: "", baseRangeMax: "", grade: "", department: "" },
    );
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const min = Number(form.baseRangeMin);
    const max = Number(form.baseRangeMax);
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "Name is required.";
    if (!form.grade.trim()) errs.grade = "Grade is required.";
    if (!(min > 0)) errs.baseRangeMin = "Enter a minimum above 0.";
    if (!(max > 0)) errs.baseRangeMax = "Enter a maximum above 0.";
    else if (min > max) errs.baseRangeMax = "Maximum must be greater than or equal to the minimum.";
    if (structures.some((s) => s.id !== editingId && s.name.trim().toLowerCase() === form.name.trim().toLowerCase())) errs.name = "A salary structure with this name already exists.";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    const payload = { name: form.name.trim(), grade: form.grade.trim(), baseRangeMin: min, baseRangeMax: max, department: form.department || null };
    const res = editingId ? await updateSalaryStructure(editingId, payload) : await createSalaryStructure(payload);
    setSaving(false);
    if (!res.success) {
      if (res.field) setErrors({ [res.field]: res.error });
      else setMessage({ ok: false, text: res.error });
      return;
    }
    if (editingId) {
      setStructures((prev) => prev.map((s) => (s.id === editingId ? { ...s, ...payload } : s)));
      setMessage({ ok: true, text: `Updated "${payload.name}".` });
    } else {
      setStructures((prev) => [...prev, { id: res.id!, ...payload, addedBy: "You" }].sort((a, b) => a.baseRangeMin - b.baseRangeMin));
      setMessage({ ok: true, text: `Created "${payload.name}". Assign staff to it so they are included in payroll runs.` });
    }
    setModalOpen(false);
    notify();
  };

  const handleDelete = async (s: Structure) => {
    if (!window.confirm(`Delete the salary structure "${s.name}"?`)) return;
    setSaving(true);
    const res = await deleteSalaryStructure(s.id);
    setSaving(false);
    if (!res.success) return setMessage({ ok: false, text: res.error });
    setStructures((prev) => prev.filter((x) => x.id !== s.id));
    setMessage({ ok: true, text: `Deleted "${s.name}".` });
    notify();
  };

  const openAssign = (s: Structure) => {
    setAssignFor(s);
    setStaffQuery("");
    setSelected(new Set(staff.filter((x) => x.salaryStructureId === s.id).map((x) => x.id)));
  };

  const saveAssign = async () => {
    if (!assignFor) return;
    const current = new Set(staff.filter((x) => x.salaryStructureId === assignFor.id).map((x) => x.id));
    const add = [...selected].filter((id) => !current.has(id));
    const remove = [...current].filter((id) => !selected.has(id));
    if (!add.length && !remove.length) return setAssignFor(null);
    setSaving(true);
    const r1 = add.length ? await assignStaffToStructure(assignFor.id, add) : { success: true as const };
    const r2 = remove.length ? await assignStaffToStructure(null, remove) : { success: true as const };
    setSaving(false);
    if (!r1.success || !r2.success) return setMessage({ ok: false, text: (!r1.success ? r1.error : !r2.success ? r2.error : "") || "Could not save." });
    setStaff((prev) =>
      prev.map((x) => (add.includes(x.id) ? { ...x, salaryStructureId: assignFor.id } : remove.includes(x.id) ? { ...x, salaryStructureId: null } : x)),
    );
    setMessage({ ok: true, text: `${assignFor.name}: ${add.length} added, ${remove.length} removed.` });
    setAssignFor(null);
    notify();
  };

  const filteredStaff = useMemo(() => {
    const q = staffQuery.toLowerCase();
    return staff.filter((s) => `${s.firstName} ${s.lastName} ${s.employeeNumber} ${s.jobTitle}`.toLowerCase().includes(q));
  }, [staff, staffQuery]);
  const structureName = (id: string | null) => structures.find((s) => s.id === id)?.name;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-lg font-black text-slate-800">Salary Structures & Bands</h2>
          <p className="text-sm font-medium text-slate-500">Pay grades and basic-pay ranges. Payroll pays each staff member the minimum (entry point) of their structure.</p>
        </div>
        <button onClick={() => openModal()} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20">
          <Plus className="w-4 h-4" />
          New Structure
        </button>
      </div>

      {message && (
        <div className={`flex justify-between items-center px-4 py-3 rounded-2xl text-sm font-bold ${message.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-500 mb-1">Total Structures</h3>
          <p className="text-3xl font-black text-slate-800">{structures.length}</p>
        </div>
        <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-500 mb-1">Active Staff Covered</h3>
          <p className="text-3xl font-black text-slate-800">{staff.length - unassigned} <span className="text-base text-slate-400">/ {staff.length}</span></p>
        </div>
        <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-500 mb-1">Not on a Structure</h3>
          <p className={`text-3xl font-black ${unassigned ? "text-amber-600" : "text-slate-800"}`}>{unassigned}</p>
          <p className="text-xs font-medium text-slate-400">These staff are skipped by payroll runs.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {structures.map((s) => (
          <div key={s.id} className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6 hover:shadow-xl transition-all duration-300 flex flex-col" data-structure={s.name}>
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center shrink-0">
                  <LayoutList className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-800">{s.name}</h3>
                  <p className="text-xs font-bold text-slate-400">Grade {s.grade}{s.department ? ` · ${s.department}` : ""}</p>
                </div>
              </div>
              <div className="flex gap-1">
                <button title="Edit" aria-label={`Edit ${s.name}`} onClick={() => openModal(s)} disabled={saving} className="text-slate-400 hover:text-primary-900 p-1 rounded-lg hover:bg-slate-50 disabled:opacity-50">
                  <Edit className="w-4 h-4" />
                </button>
                <button title="Delete" aria-label={`Delete ${s.name}`} onClick={() => handleDelete(s)} disabled={saving} className="text-slate-400 hover:text-red-600 p-1 rounded-lg hover:bg-slate-50 disabled:opacity-50">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-slate-50 rounded-2xl p-4 mb-4 flex-grow">
              <p className="text-xs font-bold text-slate-400 mb-1 uppercase tracking-wider">Basic Pay Range (monthly)</p>
              <p className="font-black text-slate-700">{kes(s.baseRangeMin)} - {kes(s.baseRangeMax)}</p>
              {s.addedBy && <p className="text-[11px] font-medium text-slate-400 mt-2">Added by {s.addedBy}</p>}
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-500">
                <Users className="w-4 h-4 text-slate-400" />
                {countFor(s.id)} Employees
              </div>
              <button onClick={() => openAssign(s)} className="text-sm font-bold text-primary-600 hover:text-primary-800">Manage Staff</button>
            </div>
          </div>
        ))}
        {structures.length === 0 && (
          <div className="col-span-full py-12 text-center bg-white/50 border border-slate-200/50 rounded-3xl">
            <p className="text-slate-500 font-medium">No salary structures yet. Create one, then assign staff to it.</p>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="font-black text-slate-800 text-lg">{editingId ? "Edit Salary Structure" : "New Salary Structure"}</h3>
              <button onClick={() => setModalOpen(false)} disabled={saving} className="text-slate-400 hover:text-slate-600 p-2 rounded-xl hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Structure Name</label>
                <input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} placeholder="e.g. Senior Teacher" disabled={saving} />
                {errors.name && <p className="text-xs font-bold text-rose-600 mt-1">{errors.name}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Basic Min (KES)</label>
                  <input name="baseRangeMin" type="number" min="0" value={form.baseRangeMin} onChange={(e) => setForm({ ...form, baseRangeMin: e.target.value })} className={input} disabled={saving} />
                  {errors.baseRangeMin && <p className="text-xs font-bold text-rose-600 mt-1">{errors.baseRangeMin}</p>}
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Basic Max (KES)</label>
                  <input name="baseRangeMax" type="number" min="0" value={form.baseRangeMax} onChange={(e) => setForm({ ...form, baseRangeMax: e.target.value })} className={input} disabled={saving} />
                  {errors.baseRangeMax && <p className="text-xs font-bold text-rose-600 mt-1">{errors.baseRangeMax}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Grade</label>
                  <input name="grade" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} className={input} placeholder="e.g. T-Scale 7" disabled={saving} />
                  {errors.grade && <p className="text-xs font-bold text-rose-600 mt-1">{errors.grade}</p>}
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Department (optional)</label>
                  <select name="department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className={input} disabled={saving}>
                    <option value="">Any</option>
                    {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setModalOpen(false)} disabled={saving} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">
                  {saving ? "Saving..." : editingId ? "Save Changes" : "Create Structure"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {assignFor && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <div>
                <h3 className="font-black text-slate-800 text-lg">Staff on {assignFor.name}</h3>
                <p className="text-xs font-medium text-slate-500">Tick staff to put them on this structure. A staff member can only be on one structure.</p>
              </div>
              <button onClick={() => setAssignFor(null)} disabled={saving} className="text-slate-400 hover:text-slate-600 p-2 rounded-xl hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 pt-4 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-9 top-1/2 translate-y-[-25%]" />
              <input value={staffQuery} onChange={(e) => setStaffQuery(e.target.value)} placeholder="Search staff..." className={input + " pl-9"} />
            </div>
            <div className="p-6 overflow-y-auto space-y-1">
              {filteredStaff.map((s) => {
                const other = s.salaryStructureId && s.salaryStructureId !== assignFor.id ? structureName(s.salaryStructureId) : null;
                return (
                  <label key={s.id} className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      data-staff={s.employeeNumber}
                      checked={selected.has(s.id)}
                      onChange={(e) => {
                        const on = e.target.checked;
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (on) next.add(s.id);
                          else next.delete(s.id);
                          return next;
                        });
                      }}
                    />
                    <span className="text-sm font-bold text-slate-700">{s.firstName} {s.lastName}</span>
                    <span className="text-xs text-slate-400">{s.employeeNumber} · {s.jobTitle}</span>
                    {other && <span className="ml-auto text-[10px] font-bold text-amber-600">now on {other}</span>}
                  </label>
                );
              })}
              {filteredStaff.length === 0 && <p className="text-sm text-slate-500">No active staff match.</p>}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-between items-center">
              <span className="text-sm font-bold text-slate-500">{selected.size} selected</span>
              <div className="flex gap-3">
                <button onClick={() => setAssignFor(null)} disabled={saving} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl">Cancel</button>
                <button onClick={saveAssign} disabled={saving} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">
                  {saving ? "Saving..." : "Save Assignments"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
