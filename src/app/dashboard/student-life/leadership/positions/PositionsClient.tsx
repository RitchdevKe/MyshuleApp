"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Award, Search, Shield, MoreVertical, Edit2, Trash2, Plus, Users, AlertCircle, X, Check, User, Briefcase, UserMinus, CheckCircle2 } from "lucide-react";
import { createLeadershipPosition, updateLeadershipPosition, deleteLeadershipPosition, vacateLeadershipPosition } from "../actions";

type StudentOpt = { id: string; name: string; admissionNumber: string; className: string };
type StaffOpt = { id: string; firstName: string; lastName: string; jobTitle: string };
type Position = {
  id: string; title: string; category: string; studentId: string | null; supervisorId: string | null;
  term: string | null; status: string; holder: StudentOpt | null; addedBy: string | null;
};
type FormState = { title: string; category: string; studentId: string; supervisorId: string; term: string; status: string };

const CATEGORIES = ["Executive", "Sports", "Welfare", "Academic"];

export default function PositionsClient({ positions: initial, students, staff, defaultTerm }: { positions: Position[]; students: StudentOpt[]; staff: StaffOpt[]; defaultTerm: string }) {
  const [positions, setPositions] = useState<Position[]>(initial);
  useEffect(() => setPositions(initial), [initial]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<Position | null>(null);
  const [form, setForm] = useState<FormState>({ title: "", category: "Executive", studentId: "", supervisorId: "", term: defaultTerm, status: "Vacant" });
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  const stats = useMemo(() => [
    { label: "Total Positions", value: positions.length, icon: Award, color: "text-blue-600", bg: "bg-blue-50" },
    { label: "Active Roles", value: positions.filter((p) => p.status === "Active").length, icon: Shield, color: "text-green-600", bg: "bg-green-50" },
    { label: "Vacant Roles", value: positions.filter((p) => p.status === "Vacant").length, icon: AlertCircle, color: "text-amber-600", bg: "bg-amber-50" },
    { label: "Executive Council", value: positions.filter((p) => p.category === "Executive").length, icon: Users, color: "text-purple-600", bg: "bg-purple-50" },
  ], [positions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return positions.filter((p) => {
      const matchesSearch = !q || p.title.toLowerCase().includes(q) || (p.holder?.name ?? "").toLowerCase().includes(q);
      return matchesSearch && (filterCategory === "All" || p.category === filterCategory);
    });
  }, [positions, searchQuery, filterCategory]);

  const done = (msg: string) => {
    setNotice({ type: "success", text: msg });
    window.dispatchEvent(new Event("leadership:changed"));
  };

  const openModal = (p?: Position) => {
    setFormError(null);
    setOpenMenuId(null);
    if (p) {
      setEditing(p);
      setForm({ title: p.title, category: p.category, studentId: p.studentId ?? "", supervisorId: p.supervisorId ?? "", term: p.term ?? "", status: p.status });
    } else {
      setEditing(null);
      setForm({ title: "", category: "Executive", studentId: "", supervisorId: "", term: defaultTerm, status: "Vacant" });
    }
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.title.trim()) { setFormError("Position title is required."); return; }
    // A holder makes the post Active; no holder makes it Vacant.
    let status = form.status;
    if (!form.studentId) status = "Vacant";
    else if (status === "Vacant") status = "Active";
    const payload = { ...form, status };
    setBusy(true);
    const res = editing ? await updateLeadershipPosition(editing.id, payload) : await createLeadershipPosition(payload);
    setBusy(false);
    if (!res.ok) { setFormError(res.error); return; }
    const local: Position = {
      id: editing?.id ?? res.id ?? `tmp-${Date.now()}`,
      title: form.title.trim(), category: form.category, studentId: form.studentId || null, supervisorId: form.supervisorId || null,
      term: form.term.trim() || null, status, holder: form.studentId ? studentById.get(form.studentId) ?? null : null, addedBy: editing?.addedBy ?? "You",
    };
    setPositions((prev) => (editing ? prev.map((p) => (p.id === editing.id ? local : p)) : [...prev, local]));
    setIsModalOpen(false);
    done(res.message);
  };

  const handleVacate = async (p: Position) => {
    setOpenMenuId(null);
    if (!window.confirm(`Vacate "${p.title}"? ${p.holder?.name ?? "The holder"} will be removed from the post.`)) return;
    setBusy(true);
    const res = await vacateLeadershipPosition(p.id);
    setBusy(false);
    if (!res.ok) { setNotice({ type: "error", text: res.error }); return; }
    setPositions((prev) => prev.map((x) => (x.id === p.id ? { ...x, studentId: null, holder: null, status: "Vacant" } : x)));
    done(res.message);
  };

  const handleDelete = async (p: Position) => {
    setOpenMenuId(null);
    if (!window.confirm(`Delete the position "${p.title}"? This cannot be undone.`)) return;
    setBusy(true);
    const res = await deleteLeadershipPosition(p.id);
    setBusy(false);
    if (!res.ok) { setNotice({ type: "error", text: res.error }); return; }
    setPositions((prev) => prev.filter((x) => x.id !== p.id));
    done(res.message);
  };

  const inputCls = "w-full px-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all";

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 relative">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Leadership Positions</h1>
        <p className="text-slate-500 mt-1">Manage student leadership roles and assignments. Each post has one holder per term.</p>
      </div>

      {notice && (
        <div role="status" className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium ${notice.type === "success" ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-800"}`}>
          <span className="flex items-center gap-2">{notice.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <div key={stat.label} className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center gap-4">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${stat.bg} ${stat.color}`}><stat.icon className="w-6 h-6" /></div>
            <div>
              <div className="text-sm font-medium text-slate-500">{stat.label}</div>
              <div className="text-2xl font-bold text-slate-800">{stat.value}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col md:flex-row items-start md:items-center gap-4 flex-1">
          <div className="relative w-full md:w-96">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input type="text" placeholder="Search positions or students..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500 transition-all shadow-sm" />
          </div>
          <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0 hide-scrollbar">
            {["All", ...CATEGORIES].map((cat) => (
              <button key={cat} onClick={() => setFilterCategory(cat)}
                className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${filterCategory === cat ? "bg-secondary-50 text-secondary-700 border-secondary-200 border" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"}`}>
                {cat}
              </button>
            ))}
          </div>
        </div>
        <button onClick={() => openModal()} disabled={busy}
          className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 transition-colors shadow-sm whitespace-nowrap disabled:opacity-50">
          <Plus className="w-4 h-4" /> Add Position
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.length === 0 ? (
          <div className="col-span-full py-12 text-center bg-white border border-slate-200 rounded-2xl border-dashed">
            <div className="mx-auto w-12 h-12 bg-slate-50 text-slate-400 rounded-full flex items-center justify-center mb-3"><Award className="w-6 h-6" /></div>
            {positions.length === 0 ? (
              <>
                <h3 className="text-lg font-medium text-slate-900">No leadership positions yet</h3>
                <p className="text-slate-500 mt-1">Click &quot;Add Position&quot; to create posts such as Head Boy, Head Girl or Games Captain.</p>
              </>
            ) : (
              <>
                <h3 className="text-lg font-medium text-slate-900">No positions found</h3>
                <p className="text-slate-500 mt-1">Try adjusting your filters or search query.</p>
              </>
            )}
          </div>
        ) : (
          filtered.map((pos) => {
            const sup = pos.supervisorId ? staffById.get(pos.supervisorId) : null;
            const supervisorName = sup ? `${sup.firstName} ${sup.lastName}` : null;
            return (
              <div key={pos.id} data-position-id={pos.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-all group relative">
                <div className="absolute top-4 right-4">
                  <button aria-label="Position actions" onClick={() => setOpenMenuId(openMenuId === pos.id ? null : pos.id)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors focus:outline-none">
                    <MoreVertical className="w-5 h-5" />
                  </button>
                  {openMenuId === pos.id && (
                    <div className="absolute right-0 mt-1 w-36 bg-white border border-slate-200 rounded-xl shadow-lg z-10 py-1 overflow-hidden">
                      <button onClick={() => openModal(pos)} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 text-left"><Edit2 className="w-4 h-4" /> Edit</button>
                      {pos.studentId && (
                        <button onClick={() => handleVacate(pos)} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-amber-700 hover:bg-amber-50 text-left"><UserMinus className="w-4 h-4" /> Vacate</button>
                      )}
                      <button onClick={() => handleDelete(pos)} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 text-left"><Trash2 className="w-4 h-4" /> Delete</button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-4 mb-4">
                  <div className="w-12 h-12 rounded-xl bg-primary-50 flex items-center justify-center text-primary-900 shadow-inner shrink-0"><Shield className="w-6 h-6" /></div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-secondary-600 bg-secondary-50 border border-secondary-100 px-2 py-0.5 rounded-full mb-1.5 inline-block">{pos.category}</span>
                    <h3 className="font-bold text-slate-800 line-clamp-1" title={pos.title}>{pos.title}</h3>
                  </div>
                </div>

                <div className="space-y-4 pt-4 border-t border-slate-100">
                  <div>
                    <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5"><User className="w-3.5 h-3.5" /> Current Holder</div>
                    {pos.holder ? (
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center text-xs font-bold text-blue-700">{pos.holder.name.charAt(0)}</div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-bold text-slate-800 truncate">{pos.holder.name}</div>
                          <div className="text-xs text-slate-500">{[pos.holder.admissionNumber, pos.holder.className].filter(Boolean).join(" · ")}</div>
                        </div>
                      </div>
                    ) : (
                      <div className="text-sm font-medium text-slate-400 italic flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-400">?</div>
                        Vacant Position
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5"><Briefcase className="w-3.5 h-3.5" /> Staff Supervisor</div>
                    {supervisorName ? <div className="text-sm font-medium text-slate-700">{supervisorName}</div> : <div className="text-sm text-slate-400 italic">Unassigned</div>}
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <div>
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">Term</div>
                      <div className="text-xs font-bold text-slate-700">{pos.term || "Not set"}</div>
                    </div>
                    <span className={`px-2.5 py-1 text-xs font-bold rounded-lg border ${pos.status === "Active" ? "bg-green-50 text-green-700 border-green-200" : pos.status === "Vacant" ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-red-50 text-red-700 border-red-200"}`}>{pos.status}</span>
                  </div>
                  {pos.addedBy && <div className="text-[10px] text-slate-400">Added by {pos.addedBy}</div>}
                </div>
              </div>
            );
          })
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-800">{editing ? "Edit Position" : "Add New Position"}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} noValidate className="p-4 space-y-4">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{formError}</div>}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Position Title *</label>
                <input name="title" type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="e.g. Head Boy" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Category *</label>
                <select name="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Assign Student (Holder)</label>
                <select name="studentId" value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className={inputCls}>
                  <option value="">-- Unassigned (Vacant) --</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.admissionNumber}{s.className ? `, ${s.className}` : ""})</option>)}
                </select>
                <p className="text-xs text-slate-500 mt-1">Leaving this blank sets the status to Vacant.</p>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Staff Supervisor</label>
                <select name="supervisorId" value={form.supervisorId} onChange={(e) => setForm({ ...form, supervisorId: e.target.value })} className={inputCls}>
                  <option value="">-- Select Staff --</option>
                  {staff.map((t) => <option key={t.id} value={t.id}>{t.firstName} {t.lastName} ({t.jobTitle || "Staff"})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Term</label>
                  <input name="term" type="text" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} className={inputCls} placeholder={defaultTerm} />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Status</label>
                  <select name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}>
                    <option value="Active">Active</option>
                    <option value="Vacant">Vacant</option>
                    <option value="Suspended">Suspended</option>
                  </select>
                </div>
              </div>
              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl transition-colors">Cancel</button>
                <button type="submit" disabled={busy} className="flex items-center gap-2 px-6 py-2 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 transition-colors shadow-sm disabled:opacity-50">
                  <Check className="w-4 h-4" /> {busy ? "Saving..." : editing ? "Save Changes" : "Create Position"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
