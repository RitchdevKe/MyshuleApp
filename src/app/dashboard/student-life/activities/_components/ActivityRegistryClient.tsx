"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Users, Activity, Search, Plus, X, Edit, Trash2, UserPlus, CheckCircle2, AlertCircle } from "lucide-react";
import {
  createActivity,
  updateActivity,
  deleteActivity,
  addActivityMember,
  removeActivityMember,
  updateActivityMemberRole,
} from "@/app/actions/student-life/activities";

type Member = { id: string; studentId: string; role: string; joinedDate: string; name: string; admissionNumber: string };
type Item = { id: string; name: string; patronId: string | null; patronName: string | null; addedBy: string | null; members: Member[] };
type StaffOpt = { id: string; name: string; jobTitle: string };
type StudentOpt = { id: string; name: string; admissionNumber: string };

export type RegistryData = { activities: Item[]; staff: StaffOpt[]; students: StudentOpt[]; roles: string[] };

const THEME = {
  CLUB: {
    title: "Clubs Registry",
    subtitle: "Student clubs and societies, their patrons and members",
    noun: "club",
    Noun: "Club",
    newLabel: "New Club",
    placeholder: "e.g. Debate Club",
    icon: Users,
    accent: "indigo",
    btn: "bg-indigo-600 hover:bg-indigo-700",
    soft: "bg-indigo-50 text-indigo-600 border-indigo-100",
  },
  SPORT: {
    title: "Sports Teams",
    subtitle: "Teams, their coaches / patrons and players",
    noun: "team",
    Noun: "Team",
    newLabel: "New Team",
    placeholder: "e.g. Football U16",
    icon: Activity,
    accent: "emerald",
    btn: "bg-emerald-600 hover:bg-emerald-700",
    soft: "bg-emerald-50 text-emerald-600 border-emerald-100",
  },
} as const;

const inputCls =
  "w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all";

export default function ActivityRegistryClient({ kind, data }: { kind: "CLUB" | "SPORT"; data: RegistryData }) {
  const t = THEME[kind];
  const Icon = t.icon;
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(data.activities);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Create / edit modal
  const [editing, setEditing] = useState<Item | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ name: "", patronId: "" });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // Members modal
  const [membersOf, setMembersOf] = useState<string | null>(null);
  const [newMember, setNewMember] = useState({ studentId: "", role: "MEMBER" });
  const [memberError, setMemberError] = useState("");
  const [memberBusy, setMemberBusy] = useState(false);

  const staffById = useMemo(() => new Map(data.staff.map((s) => [s.id, s])), [data.staff]);
  const studentById = useMemo(() => new Map(data.students.map((s) => [s.id, s])), [data.students]);
  const filtered = items.filter(
    (i) => i.name.toLowerCase().includes(search.toLowerCase()) || (i.patronName || "").toLowerCase().includes(search.toLowerCase()),
  );
  const totalMembers = items.reduce((n, i) => n + i.members.length, 0);
  const withoutPatron = items.filter((i) => !i.patronId).length;
  const current = items.find((i) => i.id === membersOf) || null;

  const flash = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    window.setTimeout(() => setNotice(null), 5000);
  };

  const openNew = () => {
    setEditing(null);
    setForm({ name: "", patronId: "" });
    setFormError("");
    setFormOpen(true);
  };
  const openEdit = (i: Item) => {
    setEditing(i);
    setForm({ name: i.name, patronId: i.patronId || "" });
    setFormError("");
    setFormOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError(`Enter the ${t.noun} name.`);
      return;
    }
    setSaving(true);
    setFormError("");
    const patron = form.patronId ? staffById.get(form.patronId) : undefined;
    const res = editing
      ? await updateActivity(editing.id, { name: form.name, patronId: form.patronId || null })
      : await createActivity(kind, { name: form.name, patronId: form.patronId || null });
    setSaving(false);
    if (!res.success) {
      setFormError(res.error || "Could not save.");
      return;
    }
    const name = form.name.trim().replace(/\s+/g, " ");
    if (editing) {
      setItems((prev) =>
        prev.map((i) => (i.id === editing.id ? { ...i, name, patronId: form.patronId || null, patronName: patron?.name ?? null } : i)),
      );
      flash(true, `${t.Noun} "${name}" updated.`);
    } else {
      setItems((prev) =>
        [...prev, { id: res.id!, name, patronId: form.patronId || null, patronName: patron?.name ?? null, addedBy: "You", members: [] }].sort(
          (a, b) => a.name.localeCompare(b.name),
        ),
      );
      flash(true, `${t.Noun} "${name}" created.`);
    }
    setFormOpen(false);
    router.refresh();
    window.dispatchEvent(new Event("activities:changed"));
  };

  const remove = async (i: Item) => {
    const extra = i.members.length ? ` Its ${i.members.length} member record(s) will also be removed.` : "";
    if (!confirm(`Delete ${t.noun} "${i.name}"?${extra}`)) return;
    const res = await deleteActivity(i.id);
    if (!res.success) return flash(false, res.error || "Could not delete.");
    setItems((prev) => prev.filter((x) => x.id !== i.id));
    flash(true, `${t.Noun} "${i.name}" deleted.`);
    router.refresh();
    window.dispatchEvent(new Event("activities:changed"));
  };

  const openMembers = (i: Item) => {
    setMembersOf(i.id);
    setNewMember({ studentId: "", role: "MEMBER" });
    setMemberError("");
  };

  const addMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current) return;
    if (!newMember.studentId) return setMemberError("Choose a student.");
    if (current.members.some((m) => m.studentId === newMember.studentId))
      return setMemberError("That student is already a member.");
    setMemberBusy(true);
    setMemberError("");
    const res = await addActivityMember(current.id, newMember.studentId, newMember.role);
    setMemberBusy(false);
    if (!res.success) return setMemberError(res.error || "Could not add the member.");
    const st = studentById.get(newMember.studentId)!;
    const m: Member = {
      id: res.id!,
      studentId: st.id,
      role: newMember.role,
      joinedDate: new Date().toISOString(),
      name: st.name,
      admissionNumber: st.admissionNumber,
    };
    setItems((prev) => prev.map((i) => (i.id === current.id ? { ...i, members: [...i.members, m] } : i)));
    setNewMember({ studentId: "", role: "MEMBER" });
    flash(true, `${st.name} added to ${current.name}.`);
    router.refresh();
    window.dispatchEvent(new Event("activities:changed"));
  };

  const dropMember = async (m: Member) => {
    if (!current) return;
    if (!confirm(`Remove ${m.name} from ${current.name}?`)) return;
    setMemberBusy(true);
    const res = await removeActivityMember(m.id);
    setMemberBusy(false);
    if (!res.success) return setMemberError(res.error || "Could not remove the member.");
    setItems((prev) => prev.map((i) => (i.id === current.id ? { ...i, members: i.members.filter((x) => x.id !== m.id) } : i)));
    flash(true, `${m.name} removed from ${current.name}.`);
    router.refresh();
    window.dispatchEvent(new Event("activities:changed"));
  };

  const changeRole = async (m: Member, role: string) => {
    if (!current) return;
    setMemberBusy(true);
    const res = await updateActivityMemberRole(m.id, role);
    setMemberBusy(false);
    if (!res.success) return setMemberError(res.error || "Could not change the role.");
    setItems((prev) =>
      prev.map((i) => (i.id === current.id ? { ...i, members: i.members.map((x) => (x.id === m.id ? { ...x, role } : x)) } : i)),
    );
    flash(true, `${m.name} is now ${role.toLowerCase()}.`);
  };

  const available = current ? data.students.filter((s) => !current.members.some((m) => m.studentId === s.id)) : [];

  return (
    <div className="p-8 space-y-6 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px]">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/60 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="flex items-center gap-2">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${t.soft}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-800">{t.title}</h2>
            <p className="text-xs font-bold text-slate-500">{t.subtitle}</p>
          </div>
        </div>
        <button onClick={openNew} className={`flex items-center gap-2 px-4 py-2 text-sm font-bold text-white rounded-xl transition-colors shadow-sm ${t.btn}`}>
          <Plus className="w-4 h-4" /> {t.newLabel}
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold border ${
            notice.ok ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"
          }`}
        >
          {notice.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />} {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: kind === "CLUB" ? "Clubs" : "Teams", value: items.length },
          { label: kind === "CLUB" ? "Members" : "Players", value: totalMembers },
          { label: "Without a patron", value: withoutPatron },
        ].map((c) => (
          <div key={c.label} className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex flex-col items-center justify-center">
            <span className="text-2xl font-black text-slate-800">{c.value}</span>
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{c.label}</span>
          </div>
        ))}
      </div>

      <div className="relative bg-white/40 p-4 rounded-2xl border border-white/60 shadow-sm">
        <Search className="absolute left-7 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder={`Search ${t.noun}s or patrons...`}
          className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((i) => (
          <div key={i.id} data-activity={i.name} className="bg-white/80 border border-slate-200/60 rounded-3xl p-6 shadow-sm hover:shadow-md transition-all">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-xl border uppercase shrink-0 ${t.soft}`}>
                  {i.name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <h3 className="font-black text-slate-800 text-lg truncate">{i.name}</h3>
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">{t.Noun}</p>
                </div>
              </div>
              <div className="flex gap-1">
                <button onClick={() => openEdit(i)} title="Edit" aria-label={`Edit ${i.name}`} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg">
                  <Edit className="w-4 h-4" />
                </button>
                <button onClick={() => remove(i)} title="Delete" aria-label={`Delete ${i.name}`} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="space-y-2 text-sm font-medium text-slate-600 mb-4">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Patron:</span>
                <span className={i.patronName ? "text-slate-700" : "text-amber-600"}>{i.patronName || "Unassigned"}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">{kind === "CLUB" ? "Members" : "Players"}:</span>
                <span className="text-slate-700 font-bold">{i.members.length}</span>
              </div>
              {i.addedBy && (
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-slate-400">Added by:</span>
                  <span className="text-slate-500">{i.addedBy}</span>
                </div>
              )}
            </div>
            <button
              onClick={() => openMembers(i)}
              className="w-full flex items-center justify-center gap-2 py-2 text-sm font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl"
            >
              <UserPlus className="w-4 h-4" /> Manage {kind === "CLUB" ? "members" : "players"}
            </button>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full py-12 text-center text-slate-500 bg-white/50 rounded-3xl border border-slate-200 border-dashed">
            {items.length === 0 ? `No ${t.noun}s yet. Use "${t.newLabel}" to add the first one.` : `No ${t.noun}s match "${search}".`}
          </div>
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="font-black text-lg text-slate-800">{editing ? `Edit ${t.Noun}` : t.newLabel}</h3>
              <button onClick={() => setFormOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submit} noValidate className="p-6 space-y-5">
              <div>
                <label htmlFor="act-name" className="block text-sm font-bold text-slate-700 mb-2">{t.Noun} name</label>
                <input
                  id="act-name"
                  type="text"
                  value={form.name}
                  maxLength={80}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={inputCls}
                  placeholder={t.placeholder}
                />
              </div>
              <div>
                <label htmlFor="act-patron" className="block text-sm font-bold text-slate-700 mb-2">Patron (optional)</label>
                <select id="act-patron" value={form.patronId} onChange={(e) => setForm({ ...form, patronId: e.target.value })} className={inputCls}>
                  <option value="">No patron yet</option>
                  {data.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} - {s.jobTitle}
                    </option>
                  ))}
                </select>
              </div>
              {formError && (
                <p role="alert" className="text-sm font-bold text-red-600 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" /> {formError}
                </p>
              )}
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setFormOpen(false)} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={`px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50 rounded-xl shadow-sm ${t.btn}`}>
                  {saving ? "Saving..." : `Save ${t.Noun}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {current && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-slate-100 bg-slate-50/50">
              <div>
                <h3 className="font-black text-lg text-slate-800">{current.name}</h3>
                <p className="text-xs font-bold text-slate-500">
                  {current.members.length} {kind === "CLUB" ? "member(s)" : "player(s)"}
                </p>
              </div>
              <button onClick={() => setMembersOf(null)} aria-label="Close" className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={addMember} noValidate className="p-6 border-b border-slate-100 flex flex-col sm:flex-row gap-3">
              <select
                aria-label="Student"
                value={newMember.studentId}
                onChange={(e) => setNewMember({ ...newMember, studentId: e.target.value })}
                className={`${inputCls} flex-1`}
              >
                <option value="">Select a student ({available.length} available)</option>
                {available.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} - {s.admissionNumber}
                  </option>
                ))}
              </select>
              <select aria-label="Role" value={newMember.role} onChange={(e) => setNewMember({ ...newMember, role: e.target.value })} className={`${inputCls} sm:w-44`}>
                {data.roles.map((r) => (
                  <option key={r} value={r}>
                    {r.charAt(0) + r.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={memberBusy} className={`px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50 rounded-xl shadow-sm whitespace-nowrap ${t.btn}`}>
                {memberBusy ? "Saving..." : "Add"}
              </button>
            </form>
            {memberError && (
              <p role="alert" className="px-6 pt-4 text-sm font-bold text-red-600 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" /> {memberError}
              </p>
            )}
            <div className="p-6 overflow-y-auto">
              {current.members.length === 0 ? (
                <p className="text-center text-sm text-slate-500 py-6">No members yet. Pick a student above to add the first one.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] font-black uppercase tracking-wider text-slate-400">
                      <th className="pb-2">Student</th>
                      <th className="pb-2">Role</th>
                      <th className="pb-2">Joined</th>
                      <th className="pb-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {current.members.map((m) => (
                      <tr key={m.id} data-member={m.name}>
                        <td className="py-2">
                          <div className="font-bold text-slate-700">{m.name}</div>
                          <div className="text-xs text-slate-400">{m.admissionNumber}</div>
                        </td>
                        <td className="py-2">
                          <select
                            aria-label={`Role of ${m.name}`}
                            value={m.role}
                            disabled={memberBusy}
                            onChange={(e) => changeRole(m, e.target.value)}
                            className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          >
                            {data.roles.map((r) => (
                              <option key={r} value={r}>
                                {r.charAt(0) + r.slice(1).toLowerCase()}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 text-xs text-slate-500">{new Date(m.joinedDate).toLocaleDateString()}</td>
                        <td className="py-2 text-right">
                          <button
                            onClick={() => dropMember(m)}
                            disabled={memberBusy}
                            aria-label={`Remove ${m.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
