"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search, Plus, ChevronLeft, ChevronRight, CheckCircle2, XCircle, AlertTriangle, Phone,
  Car, ShieldCheck, ShieldAlert, Edit2, Trash2, X, HeartPulse, Wallet, Loader2,
} from "lucide-react";
import {
  getGuardianLinks, getGuardianFormOptions, addGuardianLink, updateGuardianLink, removeGuardianLink,
} from "@/app/actions/guardians";

type Link = {
  id: string; parentId: string; name: string; phone: string; nationalIdNumber: string;
  relationship: string; canPickupFromSchool: boolean; isEmergencyContact: boolean; isFinancialSponsor: boolean;
  studentId: string; studentName: string; admissionNumber: string; className: string;
};
type Option = { id: string; label: string };

const RELATIONS = [
  { value: "FATHER", label: "Father" },
  { value: "MOTHER", label: "Mother" },
  { value: "GUARDIAN", label: "Guardian" },
  { value: "SPONSOR", label: "Sponsor" },
  { value: "OTHER", label: "Other" },
];
const relLabel = (v: string) => RELATIONS.find(r => r.value === v)?.label || v;

const FILTERS = ["All", "Pickup Authorised", "Emergency Contacts", "Sponsors", "ID Missing"] as const;
type Filter = (typeof FILTERS)[number];

const avatarGrads = [
  "from-primary-700 to-primary-900", "from-secondary-500 to-secondary-700",
  "from-indigo-500 to-violet-600", "from-emerald-500 to-teal-600",
  "from-amber-500 to-orange-500", "from-sky-500 to-blue-600",
  "from-pink-500 to-rose-600", "from-cyan-500 to-blue-500",
];
const initials = (name: string) => {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : p[0]?.[1] || "")).toUpperCase() || "NA";
};

const PAGE_SIZE = 20;
const EMPTY_FORM = {
  studentId: "", mode: "existing" as "existing" | "new", parentId: "",
  name: "", phone: "", email: "", nationalIdNumber: "",
  relationship: "GUARDIAN", canPickupFromSchool: false, isEmergencyContact: false, isFinancialSponsor: false,
};

export default function GuardiansPage() {
  const [links, setLinks] = useState<Link[]>([]);
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<Option[]>([]);
  const [parents, setParents] = useState<Option[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<Link | null>(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(""), 4000); };

  const load = useCallback(async () => {
    const res = await getGuardianLinks();
    if (!res.success) setError(res.error || "Failed to load guardians.");
    setLinks(res.data as Link[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return links.filter(g => {
      const matchSearch = !q || [g.name, g.phone, g.studentName, g.admissionNumber, g.className].some(v => v.toLowerCase().includes(q));
      const matchFilter =
        filter === "All" ||
        (filter === "Pickup Authorised" && g.canPickupFromSchool) ||
        (filter === "Emergency Contacts" && g.isEmergencyContact) ||
        (filter === "Sponsors" && g.isFinancialSponsor) ||
        (filter === "ID Missing" && !g.nationalIdNumber);
      return matchSearch && matchFilter;
    });
  }, [links, search, filter]);

  useEffect(() => { setPage(1); }, [search, filter]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const counts = {
    pickup: links.filter(g => g.canPickupFromSchool).length,
    emergency: links.filter(g => g.isEmergencyContact).length,
    verified: links.filter(g => g.nationalIdNumber).length,
    missing: links.filter(g => !g.nationalIdNumber).length,
  };

  const ensureOptions = async () => {
    if (students.length) return;
    const res = await getGuardianFormOptions();
    if (!res.success) { setFormError(res.error || "Failed to load students and parents."); return; }
    setStudents(res.students);
    setParents(res.parents);
  };

  const handleOpenAdd = () => {
    setEditing(null);
    setFormData(EMPTY_FORM);
    setFormError("");
    setIsModalOpen(true);
    ensureOptions();
  };

  const handleOpenEdit = (g: Link) => {
    setEditing(g);
    setFormData({
      ...EMPTY_FORM,
      nationalIdNumber: g.nationalIdNumber,
      relationship: g.relationship,
      canPickupFromSchool: g.canPickupFromSchool,
      isEmergencyContact: g.isEmergencyContact,
      isFinancialSponsor: g.isFinancialSponsor,
    });
    setFormError("");
    setIsModalOpen(true);
  };

  const handleDelete = async (g: Link) => {
    if (!confirm(`Remove ${g.name} as a guardian of ${g.studentName}? Their parent profile stays.`)) return;
    const res = await removeGuardianLink(g.id);
    if (!res.success) { setError(res.error || "Failed to remove the guardian."); return; }
    setError("");
    setLinks(prev => prev.filter(x => x.id !== g.id));
    flash(`${g.name} removed from ${g.studentName}.`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const flags = {
      relationship: formData.relationship,
      canPickupFromSchool: formData.canPickupFromSchool,
      isEmergencyContact: formData.isEmergencyContact,
      isFinancialSponsor: formData.isFinancialSponsor,
      nationalIdNumber: formData.nationalIdNumber,
    };
    if (!editing) {
      if (!formData.studentId) { setFormError("Select a student."); return; }
      if (formData.mode === "existing" && !formData.parentId) { setFormError("Select a parent or guardian, or add a new one."); return; }
    }
    setSaving(true);
    setFormError("");
    const res = editing
      ? await updateGuardianLink(editing.id, flags)
      : await addGuardianLink({
          ...flags,
          studentId: formData.studentId,
          ...(formData.mode === "existing"
            ? { parentId: formData.parentId }
            : { newGuardian: { name: formData.name, phone: formData.phone, email: formData.email } }),
        });
    setSaving(false);
    if (!res.success) { setFormError(res.error || "Failed to save."); return; }
    setIsModalOpen(false);
    flash(editing ? "Guardian updated." : "Guardian added.");
    if (editing) {
      setLinks(prev => prev.map(l => l.parentId === editing.parentId
        ? { ...l, nationalIdNumber: flags.nationalIdNumber.trim(), ...(l.id === editing.id ? { relationship: flags.relationship, canPickupFromSchool: flags.canPickupFromSchool, isEmergencyContact: flags.isEmergencyContact, isFinancialSponsor: flags.isFinancialSponsor } : {}) }
        : l));
    } else {
      setStudents([]); // new guardians appear in the parent list next time
      load();
    }
  };

  const field = "w-full px-3 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all bg-white";

  return (
    <div className="space-y-4">

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Pickup Authorised", value: counts.pickup, icon: Car, color: "from-indigo-600 to-violet-600" },
          { label: "Emergency Contacts", value: counts.emergency, icon: HeartPulse, color: "from-amber-500 to-orange-500" },
          { label: "ID Recorded", value: counts.verified, icon: ShieldCheck, color: "from-emerald-600 to-teal-600" },
          { label: "ID Missing", value: counts.missing, icon: ShieldAlert, color: "from-rose-600 to-red-600" },
        ].map(c => {
          const Icon = c.icon;
          return (
            <div key={c.label} className={`bg-gradient-to-br ${c.color} rounded-2xl p-4 text-white shadow-md flex items-center gap-3`}>
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0">
                <Icon className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-2xl font-black">{loading ? "–" : c.value}</p>
                <p className="text-xs font-bold text-white/80 leading-tight">{c.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Table card */}
      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden">

        {/* Toolbar */}
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search guardians or students..."
                aria-label="Search guardians or students"
                className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400 transition-all w-56 placeholder:text-slate-400"
              />
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {FILTERS.map(s => (
                <button key={s} onClick={() => setFilter(s)} aria-pressed={filter === s}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${filter === s ? "bg-primary-900 text-white shadow-md shadow-primary-900/20" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md shadow-primary-900/20 hover:-translate-y-0.5 transition-all"
          >
            <Plus className="w-4 h-4" /> Add Guardian
          </button>
        </div>

        {(error || notice) && (
          <div role={error ? "alert" : "status"} className={`mx-5 my-3 px-4 py-2.5 rounded-xl text-sm font-bold border ${error ? "bg-red-50 text-red-700 border-red-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
            {error || notice}
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Guardian</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Relation</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Phone</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Student</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Pickup</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Emergency</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Pays Fees</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">ID</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="px-5 py-8 text-center text-sm font-bold text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-2" />Loading guardians...</td></tr>
              ) : visible.length === 0 ? (
                <tr><td colSpan={9} className="px-5 py-8 text-center text-sm font-bold text-slate-500">No guardians found.</td></tr>
              ) : (
                visible.map((g, i) => (
                  <tr key={g.id} className="hover:bg-primary-50/40 border-l-4 border-transparent hover:border-l-secondary-500 transition-all group">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${avatarGrads[i % avatarGrads.length]} flex items-center justify-center text-white text-[10px] font-black shadow-sm flex-shrink-0`}>
                          {initials(g.name)}
                        </div>
                        <p className="font-bold text-slate-800 text-sm">{g.name}</p>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-lg">{relLabel(g.relationship)}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <a href={`tel:${g.phone.replace(/\s/g, "")}`} className="flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-primary-700">
                        <Phone className="w-3 h-3 text-slate-400" />{g.phone}
                      </a>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-[10px] font-bold text-primary-800 bg-primary-50 border border-primary-100 px-2 py-0.5 rounded-lg">
                        {g.studentName}{g.className ? ` · ${g.className}` : ""}
                      </span>
                    </td>
                    {[g.canPickupFromSchool, g.isEmergencyContact, g.isFinancialSponsor].map((on, k) => (
                      <td key={k} className="px-5 py-3.5">
                        {on ? (
                          <span className="flex items-center gap-1 text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg w-fit"><CheckCircle2 className="w-3 h-3" /> Yes</span>
                        ) : (
                          <span className="flex items-center gap-1 text-xs font-black text-slate-500 bg-slate-50 border border-slate-200 px-2 py-1 rounded-lg w-fit"><XCircle className="w-3 h-3" /> No</span>
                        )}
                      </td>
                    ))}
                    <td className="px-5 py-3.5">
                      {g.nationalIdNumber ? (
                        <span className="flex items-center gap-1 text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg w-fit"><ShieldCheck className="w-3 h-3" /> {g.nationalIdNumber}</span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs font-black text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg w-fit"><AlertTriangle className="w-3 h-3" /> Missing</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button onClick={() => handleOpenEdit(g)} aria-label={`Edit ${g.name} for ${g.studentName}`} title="Edit"
                          className="p-1.5 text-primary-600 bg-primary-50 hover:bg-primary-100 border border-primary-100 rounded-lg">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleDelete(g)} aria-label={`Remove ${g.name} from ${g.studentName}`} title="Remove"
                          className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-100 rounded-lg">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60">
          <span className="font-bold">Showing <span className="text-primary-900">{visible.length}</span> of {filtered.length} guardian links</span>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="flex items-center gap-1 px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <span className="px-3 font-black text-primary-900">{page} / {pages}</span>
            <button onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={page >= pages} className="flex items-center gap-1 px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h2 className="text-lg font-bold text-slate-800">
                {editing ? `Edit ${editing.name} · ${editing.studentName}` : "Add Guardian to a Student"}
              </h2>
              <button onClick={() => setIsModalOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              <form id="guardianForm" onSubmit={handleSubmit} className="space-y-4">
                {formError && <p role="alert" className="text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{formError}</p>}

                {!editing && (
                  <>
                    <div>
                      <label htmlFor="g-student" className="block text-sm font-bold text-slate-700 mb-1">Student *</label>
                      <select id="g-student" value={formData.studentId} onChange={e => setFormData({ ...formData, studentId: e.target.value })} className={field}>
                        <option value="">{students.length ? "Select a student" : "Loading students..."}</option>
                        {students.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                    </div>
                    <div className="flex gap-2">
                      {(["existing", "new"] as const).map(m => (
                        <button key={m} type="button" onClick={() => setFormData({ ...formData, mode: m })} aria-pressed={formData.mode === m}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black ${formData.mode === m ? "bg-primary-900 text-white" : "bg-slate-100 text-slate-600"}`}>
                          {m === "existing" ? "Existing parent / guardian" : "New guardian"}
                        </button>
                      ))}
                    </div>
                    {formData.mode === "existing" ? (
                      <div>
                        <label htmlFor="g-parent" className="block text-sm font-bold text-slate-700 mb-1">Parent / Guardian *</label>
                        <select id="g-parent" value={formData.parentId} onChange={e => setFormData({ ...formData, parentId: e.target.value })} className={field}>
                          <option value="">{parents.length ? "Select a parent or guardian" : "Loading..."}</option>
                          {parents.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                        </select>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label htmlFor="g-name" className="block text-sm font-bold text-slate-700 mb-1">Full Name *</label>
                          <input id="g-name" type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className={field} placeholder="e.g. Peter Kamau" />
                        </div>
                        <div>
                          <label htmlFor="g-phone" className="block text-sm font-bold text-slate-700 mb-1">Phone *</label>
                          <input id="g-phone" type="tel" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} className={field} placeholder="+254..." />
                        </div>
                        <div>
                          <label htmlFor="g-email" className="block text-sm font-bold text-slate-700 mb-1">Email (optional)</label>
                          <input id="g-email" type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className={field} />
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="g-rel" className="block text-sm font-bold text-slate-700 mb-1">Relation to Student *</label>
                    <select id="g-rel" value={formData.relationship} onChange={e => setFormData({ ...formData, relationship: e.target.value })} className={field}>
                      {RELATIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="g-id" className="block text-sm font-bold text-slate-700 mb-1">National ID Number</label>
                    <input id="g-id" type="text" value={formData.nationalIdNumber} onChange={e => setFormData({ ...formData, nationalIdNumber: e.target.value })} className={field} placeholder="Checked at pickup" />
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-2">
                  {([
                    ["canPickupFromSchool", "Can pick up from school", Car],
                    ["isEmergencyContact", "Emergency contact", HeartPulse],
                    ["isFinancialSponsor", "Pays fees", Wallet],
                  ] as const).map(([key, label, Icon]) => (
                    <label key={key} className="flex items-center gap-2 text-sm font-bold text-slate-700 cursor-pointer">
                      <input type="checkbox" checked={formData[key]} onChange={e => setFormData({ ...formData, [key]: e.target.checked })}
                        className="w-4 h-4 text-primary-600 rounded border-slate-300 focus:ring-primary-500" />
                      <Icon className="w-4 h-4 text-slate-400" /> {label}
                    </label>
                  ))}
                </div>
              </form>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-2">
              <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
                Cancel
              </button>
              <button type="submit" form="guardianForm" disabled={saving} className="px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md shadow-primary-900/20 transition-all disabled:opacity-60">
                {saving ? "Saving..." : editing ? "Save Changes" : "Add Guardian"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
