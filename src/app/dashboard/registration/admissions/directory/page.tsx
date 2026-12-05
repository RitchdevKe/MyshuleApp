'use client';

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Search, Plus, LayoutGrid, List, GraduationCap, Phone, User, X, Download } from "lucide-react";
import {
  getStudentsDirectory, getStudentFormOptions, createStudent, updateStudent, deleteStudent, type StudentInput,
} from "@/app/actions/students";

type Row = {
  id: string;
  admissionNumber: string;
  name: string;
  firstName: string;
  lastName: string;
  initials: string;
  classId: string;
  grade: string;
  streamId: string;
  stream: string;
  branch: string;
  status: string;
  phone: string;
  parent: string;
  parentId: string;
  relationship: string;
  joined: string;
  enrollmentDate: string;
  dateOfBirth: string;
  gender: string;
  medicalConditions: string;
};

type Options = Awaited<ReturnType<typeof getStudentFormOptions>>;

const STATUS_LABEL: Record<string, string> = { ACTIVE: "Active", SUSPENDED: "Suspended", ALUMNI: "Alumni", TRANSFERRED: "Transferred" };

const statusConfig: Record<string, { dot: string; bg: string; text: string; border: string }> = {
  ACTIVE:      { dot: "bg-emerald-500", bg: "bg-emerald-100", text: "text-emerald-700", border: "border-emerald-200" },
  SUSPENDED:   { dot: "bg-rose-500",    bg: "bg-rose-100",    text: "text-rose-700",    border: "border-rose-200" },
  ALUMNI:      { dot: "bg-slate-500",   bg: "bg-slate-100",   text: "text-slate-700",   border: "border-slate-200" },
  TRANSFERRED: { dot: "bg-indigo-500",  bg: "bg-indigo-100",  text: "text-indigo-700",  border: "border-indigo-200" },
};

const avatarColors = [
  "from-primary-700 to-primary-900",
  "from-secondary-500 to-secondary-700",
  "from-indigo-500 to-violet-600",
  "from-emerald-500 to-teal-600",
  "from-amber-500 to-orange-500",
];

// YYYY-MM-DD in the user's local time (dates are stored as local midnight).
function toInputDate(d: string | Date | null | undefined) {
  if (!d) return "";
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

const EMPTY_FORM: StudentInput & { classId: string } = {
  firstName: "", lastName: "", admissionNumber: "", dateOfBirth: "", gender: "", enrollmentDate: "",
  status: "ACTIVE", medicalConditions: "", classId: "", streamId: "", parentId: "", relationship: "GUARDIAN",
};

export default function DirectoryPage() {
  const [students, setStudents] = useState<Row[]>([]);
  const [options, setOptions]   = useState<Options | null>(null);
  const [search,   setSearch]   = useState("");
  const [status,   setStatus]   = useState("All");
  const [grade,    setGrade]    = useState("All Grades");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const [loading, setLoading]   = useState(true);
  const [loadError, setLoadError] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [parentQuery, setParentQuery] = useState("");

  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(""), 4000); };

  const load = useCallback(async () => {
    const res = await getStudentsDirectory();
    if (!res.success) { setLoadError(res.error || "Failed to load students."); setLoading(false); return; }
    setStudents(res.data.map((s: any) => {
      const enrollment = s.enrollments?.[0];
      const link = s.parents?.[0];
      const parentRel = link?.parent;
      return {
        id: s.id,
        admissionNumber: s.admissionNumber,
        name: `${s.firstName} ${s.lastName}`,
        firstName: s.firstName,
        lastName: s.lastName,
        initials: `${s.firstName?.[0] || ""}${s.lastName?.[0] || ""}`.toUpperCase(),
        classId: enrollment?.classId || "",
        grade: enrollment?.class?.name || "Unassigned",
        streamId: enrollment?.streamId || "",
        stream: enrollment?.stream?.name || "",
        branch: enrollment?.class?.branch?.name || "",
        status: s.status,
        phone: parentRel?.phonePrimary || "N/A",
        parent: parentRel ? `${parentRel.firstName} ${parentRel.lastName}` : "N/A",
        parentId: parentRel?.id || "",
        relationship: link?.relationship || "GUARDIAN",
        joined: s.enrollmentDate ? new Date(s.enrollmentDate).toLocaleDateString() : "Unknown",
        enrollmentDate: toInputDate(s.enrollmentDate),
        dateOfBirth: toInputDate(s.dateOfBirth),
        gender: s.gender,
        medicalConditions: s.medicalConditions || "",
      };
    }));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    getStudentFormOptions().then(setOptions).catch(() => setOptions(null));
  }, [load]);

  const gradeNames = useMemo(() => (options?.classes || []).map(c => c.name), [options]);
  const streamsForClass = useMemo(
    () => options?.classes.find(c => c.id === form.classId)?.streams || [],
    [options, form.classId]
  );
  const parentChoices = useMemo(() => {
    const q = parentQuery.trim().toLowerCase();
    const list = options?.parents || [];
    const matches = q
      ? list.filter(p => `${p.firstName} ${p.lastName} ${p.phonePrimary}`.toLowerCase().includes(q))
      : list;
    const selected = list.find(p => p.id === form.parentId);
    const top = matches.slice(0, 50);
    return selected && !top.includes(selected) ? [selected, ...top] : top;
  }, [options, parentQuery, form.parentId]);

  const openAddModal = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, enrollmentDate: toInputDate(new Date()) });
    setParentQuery("");
    setFormError("");
    setIsModalOpen(true);
  };

  const openEditModal = (s: Row) => {
    setEditingId(s.id);
    setForm({
      firstName: s.firstName, lastName: s.lastName, admissionNumber: s.admissionNumber,
      dateOfBirth: s.dateOfBirth, gender: s.gender, enrollmentDate: s.enrollmentDate,
      status: s.status, medicalConditions: s.medicalConditions,
      classId: s.classId, streamId: s.streamId, parentId: s.parentId, relationship: s.relationship,
    });
    setParentQuery("");
    setFormError("");
    setIsModalOpen(true);
  };

  const handleDelete = async (s: Row) => {
    if (!confirm(`Delete ${s.name} (${s.admissionNumber})? This is only for records entered by mistake.`)) return;
    const res = await deleteStudent(s.id);
    if (!res.success) { alert(res.error || "Failed to delete student."); return; }
    setStudents(prev => prev.filter(x => x.id !== s.id));
    flash("Student deleted.");
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    const { classId, ...payload } = form;
    if (classId && !payload.streamId) { setSaving(false); setFormError("Select a stream for the chosen class."); return; }
    const res = editingId ? await updateStudent(editingId, payload) : await createStudent(payload);
    setSaving(false);
    if (!res.success) { setFormError(res.error || "Failed to save student."); return; }
    setIsModalOpen(false);
    await load();
    flash((res as any).warning || (editingId ? "Student updated." : "Student added."));
  };

  const exportCsv = () => {
    const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const rows = [["Admission No", "Name", "Class", "Stream", "Status", "Parent", "Phone", "Joined"]]
      .concat(filtered.map(s => [s.admissionNumber, s.name, s.grade, s.stream, STATUS_LABEL[s.status] || s.status, s.parent, s.phone, s.joined]));
    const url = URL.createObjectURL(new Blob([rows.map(r => r.map(cell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "students.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = students.filter(s => {
    const q = search.toLowerCase();
    const matchSearch = !search || s.name.toLowerCase().includes(q) || s.admissionNumber.toLowerCase().includes(q);
    const matchStatus = status === "All" || s.status === status;
    const matchGrade  = grade === "All Grades" || s.grade === grade;
    return matchSearch && matchStatus && matchGrade;
  });

  const field = "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500";

  return (
    <div className="space-y-4">
      {notice && (
        <div role="status" className="fixed top-6 right-6 z-[100] bg-slate-800 text-white px-5 py-3 rounded-2xl shadow-2xl text-sm font-bold max-w-md">{notice}</div>
      )}

      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col">
        <div className="p-5 border-b border-slate-100 bg-white/80 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search by name or Adm No..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:bg-white w-72 transition-all"
              />
            </div>

            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl p-1">
              <button aria-label="List view" onClick={() => setViewMode("list")} className={`p-1.5 rounded-lg transition-colors ${viewMode === "list" ? "bg-white shadow text-primary-700" : "text-slate-400 hover:text-slate-600"}`}>
                <List className="w-4 h-4" />
              </button>
              <button aria-label="Grid view" onClick={() => setViewMode("grid")} className={`p-1.5 rounded-lg transition-colors ${viewMode === "grid" ? "bg-white shadow text-primary-700" : "text-slate-400 hover:text-slate-600"}`}>
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
            <span className="text-xs font-bold text-slate-500">{filtered.length} of {students.length}</span>
          </div>

          <div className="flex items-center gap-3">
            <button onClick={openAddModal} className="bg-primary-600 hover:bg-primary-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-colors">
              <Plus className="w-4 h-4" /> Add Student
            </button>
            <button onClick={exportCsv} className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 flex items-center gap-2 hover:bg-slate-50">
              <Download className="w-4 h-4" /> Export
            </button>
            <select aria-label="Filter by class" value={grade} onChange={e => setGrade(e.target.value)} className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-500">
              <option value="All Grades">All Classes</option>
              {gradeNames.map(g => <option key={g} value={g}>{g}</option>)}
              <option value="Unassigned">Unassigned</option>
            </select>
            <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)} className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-500">
              <option value="All">All Status</option>
              {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm font-bold">Loading...</div>
        ) : loadError ? (
          <div className="p-8 text-center text-red-600 text-sm font-bold">{loadError}</div>
        ) : viewMode === "list" ? (
          <div className="overflow-x-auto min-h-[500px]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Adm No.</th>
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Student</th>
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Class & Stream</th>
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Parent / Contact</th>
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Joined</th>
                  <th className="px-5 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                  <th className="px-5 py-4"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s, i) => {
                  const cfg = statusConfig[s.status] || statusConfig.ACTIVE;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-5 py-4"><span className="text-[10px] font-black text-slate-500">{s.admissionNumber}</span></td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-white text-[11px] font-black shadow-sm bg-gradient-to-br ${avatarColors[i % avatarColors.length]} flex-shrink-0`}>{s.initials}</div>
                          <p className="font-bold text-sm text-slate-800">{s.name}</p>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <span className="flex items-center gap-1 text-[11px] font-black text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                            <GraduationCap className="w-3 h-3 text-slate-400" /> {s.grade}
                          </span>
                          <span className="text-[11px] font-bold text-slate-500">{s.stream}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-xs font-bold text-slate-700">{s.parent}</p>
                        <p className="text-[10px] font-medium text-slate-400 mt-0.5 flex items-center gap-1"><Phone className="w-2.5 h-2.5" /> {s.phone}</p>
                      </td>
                      <td className="px-5 py-4"><p className="text-xs font-bold text-slate-600">{s.joined}</p></td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wide ${cfg.bg} ${cfg.text} ${cfg.border}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} /> {STATUS_LABEL[s.status] || s.status}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button aria-label={`Edit ${s.name}`} onClick={() => openEditModal(s)} className="px-2 py-1 bg-amber-50 text-amber-600 hover:bg-amber-100 rounded border border-amber-200 text-[10px] font-bold uppercase transition">Edit</button>
                          <button aria-label={`Delete ${s.name}`} onClick={() => handleDelete(s)} className="px-2 py-1 bg-red-50 text-red-600 hover:bg-red-100 rounded border border-red-200 text-[10px] font-bold uppercase transition">Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="px-5 py-12 text-center text-slate-500 text-sm font-bold">No students found matching your criteria.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 min-h-[500px]">
            {filtered.map((s, i) => {
              const cfg = statusConfig[s.status] || statusConfig.ACTIVE;
              return (
                <div key={s.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:border-primary-200 transition-all flex flex-col overflow-hidden">
                  <div className="p-5 flex-1">
                    <div className="flex justify-between items-start mb-4">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white text-sm font-black shadow-sm bg-gradient-to-br ${avatarColors[i % avatarColors.length]}`}>{s.initials}</div>
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${cfg.dot}`} title={STATUS_LABEL[s.status]} />
                        <div className="flex flex-col gap-1">
                          <button aria-label={`Edit ${s.name}`} onClick={() => openEditModal(s)} className="text-[9px] font-bold uppercase px-1.5 py-0.5 bg-amber-50 text-amber-600 rounded border border-amber-200 hover:bg-amber-100">Edit</button>
                          <button aria-label={`Delete ${s.name}`} onClick={() => handleDelete(s)} className="text-[9px] font-bold uppercase px-1.5 py-0.5 bg-red-50 text-red-600 rounded border border-red-200 hover:bg-red-100">Del</button>
                        </div>
                      </div>
                    </div>
                    <p className="text-xs font-black text-primary-500 tracking-wider mb-0.5">{s.admissionNumber}</p>
                    <h3 className="font-bold text-slate-900 leading-tight mb-4">{s.name}</h3>
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
                        <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">{s.grade}</span> {s.stream && <>&bull; {s.stream}</>}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500"><User className="w-3.5 h-3.5 text-slate-400" /><span className="truncate">{s.parent}</span></div>
                      <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500"><Phone className="w-3.5 h-3.5 text-slate-400" /><span>{s.phone}</span></div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-slate-800">{editingId ? "Edit Student" : "Add New Student"}</h2>
              <button aria-label="Close" onClick={() => setIsModalOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              <form id="student-form" onSubmit={handleSaveModal} className="space-y-4">
                {formError && <p className="text-sm font-bold text-red-600">{formError}</p>}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">First Name</label>
                    <input required value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} className={field} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Last Name</label>
                    <input required value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} className={field} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Admission No</label>
                    <input value={form.admissionNumber} onChange={e => setForm({ ...form, admissionNumber: e.target.value })} className={field} placeholder={editingId ? "" : "Leave blank to auto-generate"} required={!!editingId} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Status</label>
                    <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })} className={field}>
                      {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Date of Birth</label>
                    <input required type="date" value={form.dateOfBirth} onChange={e => setForm({ ...form, dateOfBirth: e.target.value })} className={field} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Gender</label>
                    <select required value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })} className={field}>
                      <option value="">Select...</option>
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Admission Date</label>
                    <input type="date" value={form.enrollmentDate} onChange={e => setForm({ ...form, enrollmentDate: e.target.value })} className={field} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Medical Conditions</label>
                    <input value={form.medicalConditions} onChange={e => setForm({ ...form, medicalConditions: e.target.value })} className={field} placeholder="Optional" />
                  </div>

                  <div className="col-span-2 pt-2 border-t border-slate-100">
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-wider">
                      Class {options?.activeYear ? `(${options.activeYear.name})` : ""}
                    </h3>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Class</label>
                    <select value={form.classId} onChange={e => setForm({ ...form, classId: e.target.value, streamId: "" })} className={field}>
                      <option value="">Not assigned</option>
                      {(options?.classes || []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Stream</label>
                    <select value={form.streamId} onChange={e => setForm({ ...form, streamId: e.target.value })} disabled={!form.classId} className={`${field} disabled:opacity-60`}>
                      <option value="">{form.classId ? "Select stream..." : "Choose a class first"}</option>
                      {streamsForClass.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>

                  <div className="col-span-2 pt-2 border-t border-slate-100">
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-wider">Parent / Guardian</h3>
                    <p className="text-[11px] text-slate-400 mt-1">Pick an existing parent. New parents are added under Registration → Parents.</p>
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <input value={parentQuery} onChange={e => setParentQuery(e.target.value)} className={field} placeholder="Search parents by name or phone..." aria-label="Search parents" />
                    <select aria-label="Parent" value={form.parentId} onChange={e => setForm({ ...form, parentId: e.target.value })} className={field}>
                      <option value="">No parent linked</option>
                      {parentChoices.map(p => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} · {p.phonePrimary}</option>)}
                    </select>
                  </div>
                  {form.parentId && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Relationship</label>
                      <select value={form.relationship} onChange={e => setForm({ ...form, relationship: e.target.value })} className={field}>
                        <option value="FATHER">Father</option>
                        <option value="MOTHER">Mother</option>
                        <option value="GUARDIAN">Guardian</option>
                        <option value="SPONSOR">Sponsor</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                  )}
                </div>
              </form>
            </div>

            <div className="p-5 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
              <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-sm font-bold hover:bg-slate-50 transition-colors">Cancel</button>
              <button type="submit" form="student-form" disabled={saving} className="px-4 py-2 bg-primary-600 text-white rounded-xl text-sm font-bold hover:bg-primary-700 transition-colors disabled:opacity-50">
                {saving ? "Saving..." : editingId ? "Save Changes" : "Add Student"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
