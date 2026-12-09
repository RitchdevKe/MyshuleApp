"use client";

import React, { useMemo, useRef, useState, useTransition } from "react";
import { Search, MessageSquareWarning, ShieldCheck, Plus, X, Trash2, Edit, UserCheck, CheckCircle2, AlertCircle, RotateCcw, EyeOff } from "lucide-react";
import { createGrievance, updateGrievance, deleteGrievance, assignGrievance, resolveGrievance, reopenGrievance } from "./actions";

export type GrievanceRow = {
  id: string;
  isAnonymous: boolean;
  staffId: string | null;
  reporter: string | null;
  subject: string;
  category: string;
  severity: string;
  status: string;
  createdAt: string;
  assignee: { id: string; name: string } | null;
  resolution: { note: string; at: string } | null;
};
type StaffOption = { id: string; firstName: string; lastName: string };

const CATEGORIES = ["Workplace Safety", "Harassment", "Discrimination", "Compensation", "Management", "Working Conditions", "Workload", "Other"];
const SEVERITIES = ["Low", "Medium", "High"];
const inputCls = "w-full px-4 py-2 bg-slate-50 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500";

type ActionKind = "assign" | "resolve" | "reopen";

export default function GrievanceClient({ initialRows, staffMembers, openNew }: { initialRows: GrievanceRow[]; staffMembers: StaffOption[]; openNew: boolean }) {
  const [rows, setRows] = useState(initialRows);
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const blank = { isAnonymous: false, staffId: "", subject: "", category: "Workplace Safety", severity: "Medium" };
  const [formOpen, setFormOpen] = useState(openNew);
  const [editing, setEditing] = useState<GrievanceRow | null>(null);
  const [form, setForm] = useState(blank);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");

  const [action, setAction] = useState<null | { kind: ActionKind; row: GrievanceRow }>(null);
  const [actionValue, setActionValue] = useState("");
  const [actionError, setActionError] = useState("");

  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 6000);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (g) =>
        (statusFilter === "All" || g.status === statusFilter) &&
        (!q || g.subject.toLowerCase().includes(q) || g.category.toLowerCase().includes(q) || (g.reporter ?? "").toLowerCase().includes(q) || (g.assignee?.name ?? "").toLowerCase().includes(q)),
    );
  }, [rows, search, statusFilter]);

  const openForm = (g?: GrievanceRow) => {
    setFieldErrors({});
    setFormError("");
    setEditing(g ?? null);
    setForm(g ? { isAnonymous: g.isAnonymous, staffId: g.staffId ?? "", subject: g.subject, category: g.category, severity: g.severity } : blank);
    setFormOpen(true);
  };

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError("");
    const input = { ...form, staffId: form.isAnonymous ? null : form.staffId };
    startTransition(async () => {
      if (editing) {
        const res = await updateGrievance(editing.id, input);
        if (!res.success) {
          setFormError(res.error);
          setFieldErrors(res.fieldErrors ?? {});
          return;
        }
        setRows((list) =>
          list.map((g) =>
            g.id === editing.id
              ? { ...g, subject: form.subject.trim(), category: form.category, severity: form.severity, ...(form.isAnonymous ? { isAnonymous: true, staffId: null, reporter: null } : {}) }
              : g,
          ),
        );
        flash(true, "Grievance updated.");
      } else {
        const res = await createGrievance(input);
        if (!res.success) {
          setFormError(res.error);
          setFieldErrors(res.fieldErrors ?? {});
          return;
        }
        const s = staffMembers.find((x) => x.id === form.staffId);
        setRows((list) => [
          {
            id: res.data!.id,
            isAnonymous: form.isAnonymous,
            staffId: form.isAnonymous ? null : form.staffId,
            reporter: form.isAnonymous || !s ? null : `${s.firstName} ${s.lastName}`,
            subject: form.subject.trim(),
            category: form.category,
            severity: form.severity,
            status: "Open",
            createdAt: res.data!.createdAt,
            assignee: null,
            resolution: null,
          },
          ...list,
        ]);
        flash(true, "Grievance logged.");
      }
      setFormOpen(false);
    });
  };

  const openAction = (kind: ActionKind, row: GrievanceRow) => {
    setAction({ kind, row });
    setActionValue(kind === "assign" ? row.assignee?.id ?? "" : "");
    setActionError("");
  };

  const submitAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!action) return;
    const { kind, row } = action;
    setActionError("");
    startTransition(async () => {
      if (kind === "assign") {
        const res = await assignGrievance(row.id, actionValue);
        if (!res.success) return setActionError(res.error);
        setRows((list) => list.map((g) => (g.id === row.id ? { ...g, status: "Investigating", assignee: { id: actionValue, name: res.data!.assigneeName } } : g)));
        flash(true, `Assigned to ${res.data!.assigneeName}; status is now Investigating.`);
      } else if (kind === "resolve") {
        const res = await resolveGrievance(row.id, actionValue);
        if (!res.success) return setActionError(res.error);
        setRows((list) => list.map((g) => (g.id === row.id ? { ...g, status: "Resolved", resolution: { note: actionValue.trim(), at: new Date().toISOString() } } : g)));
        flash(true, "Grievance resolved.");
      } else {
        const res = await reopenGrievance(row.id, actionValue);
        if (!res.success) return setActionError(res.error);
        setRows((list) => list.map((g) => (g.id === row.id ? { ...g, status: res.data!.status, resolution: null } : g)));
        flash(true, `Grievance reopened (${res.data!.status}).`);
      }
      setAction(null);
    });
  };

  const handleDelete = (g: GrievanceRow) => {
    if (!confirm("Delete this grievance? Only do this if it was logged in error.")) return;
    startTransition(async () => {
      const res = await deleteGrievance(g.id);
      if (!res.success) return flash(false, res.error);
      setRows((list) => list.filter((x) => x.id !== g.id));
      flash(true, "Grievance deleted.");
    });
  };

  const count = (s: string) => rows.filter((g) => g.status === s).length;

  return (
    <div className="space-y-6">
      {notice && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
          {notice.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {notice.text}
        </div>
      )}
      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-primary-50 text-primary-600 rounded-2xl hidden md:block">
              <MessageSquareWarning className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-800">Grievance Resolution</h2>
              <p className="text-sm font-medium text-slate-500">Log, assign an investigator, and resolve with a note. Anonymous reports never show the reporter.</p>
            </div>
          </div>
          <div className="flex gap-4">
            <Stat value={count("Open")} label="Open" tone="text-slate-800" />
            <Stat value={count("Investigating")} label="Investigating" tone="text-amber-600" />
            <Stat value={count("Resolved")} label="Resolved" tone="text-emerald-600" last />
          </div>
        </div>

        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search grievances..."
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <div className="flex gap-2">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm">
              <option value="All">All statuses</option>
              <option>Open</option>
              <option>Investigating</option>
              <option>Resolved</option>
            </select>
            <button onClick={() => openForm()} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm">
              <Plus className="w-4 h-4" />
              New Grievance
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-medium">{rows.length === 0 ? "No grievances logged." : "No grievances match your search or filter."}</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50">
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Date</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Reporter</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Subject & Category</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Severity</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status / Investigator</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((g) => (
                  <tr key={g.id} data-row={g.subject} className="hover:bg-slate-50/50 transition-colors align-top">
                    <td className="py-4 px-6 text-sm font-bold text-slate-700">{new Date(g.createdAt).toLocaleDateString("en-KE")}</td>
                    <td className="py-4 px-6 text-sm">
                      {g.isAnonymous ? (
                        <span className="inline-flex items-center gap-1 text-slate-500 font-bold">
                          <EyeOff className="w-3.5 h-3.5" /> Anonymous
                        </span>
                      ) : (
                        <span className="font-bold text-slate-800">{g.reporter ?? "Unknown"}</span>
                      )}
                    </td>
                    <td className="py-4 px-6">
                      <p className="font-bold text-slate-800 text-sm">{g.subject}</p>
                      <p className="text-xs text-slate-500">{g.category}</p>
                      {g.resolution && <p className="text-xs text-emerald-700 mt-1 max-w-xs">Resolution: {g.resolution.note}</p>}
                    </td>
                    <td className="py-4 px-6">
                      <span className={`px-2 py-1 text-[10px] font-black uppercase rounded-md ${g.severity === "High" ? "bg-rose-50 text-rose-600" : g.severity === "Medium" ? "bg-amber-50 text-amber-600" : "bg-slate-100 text-slate-600"}`}>{g.severity}</span>
                    </td>
                    <td className="py-4 px-6">
                      <span className={`px-3 py-1 text-xs font-bold rounded-lg ${g.status === "Resolved" ? "bg-emerald-50 text-emerald-600" : g.status === "Investigating" ? "bg-amber-50 text-amber-600" : "bg-blue-50 text-blue-600"}`}>{g.status}</span>
                      <p className="text-[11px] text-slate-500 mt-1">{g.assignee ? `Investigator: ${g.assignee.name}` : "Not assigned"}</p>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="flex justify-end gap-1">
                        {g.status !== "Resolved" ? (
                          <>
                            <IconBtn title={g.assignee ? "Reassign" : "Assign investigator"} onClick={() => openAction("assign", g)} tone="text-amber-600 hover:bg-amber-50">
                              <UserCheck className="w-4 h-4" />
                            </IconBtn>
                            <IconBtn title="Resolve" onClick={() => openAction("resolve", g)} tone="text-emerald-600 hover:bg-emerald-50">
                              <ShieldCheck className="w-4 h-4" />
                            </IconBtn>
                            <IconBtn title="Edit" onClick={() => openForm(g)} tone="text-primary-600 hover:bg-primary-50">
                              <Edit className="w-4 h-4" />
                            </IconBtn>
                          </>
                        ) : (
                          <IconBtn title="Reopen" onClick={() => openAction("reopen", g)} tone="text-slate-600 hover:bg-slate-100">
                            <RotateCcw className="w-4 h-4" />
                          </IconBtn>
                        )}
                        {g.status === "Open" && (
                          <IconBtn title="Delete" onClick={() => handleDelete(g)} tone="text-rose-600 hover:bg-rose-50">
                            <Trash2 className="w-4 h-4" />
                          </IconBtn>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {formOpen && (
        <Modal title={editing ? "Edit Grievance" : "Log Grievance"} onClose={() => setFormOpen(false)}>
          <form onSubmit={submitForm} noValidate className="p-6 space-y-4">
            {formError && <p className="text-sm font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">{formError}</p>}
            <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
              <input
                type="checkbox"
                name="isAnonymous"
                checked={form.isAnonymous}
                disabled={!!editing?.isAnonymous}
                onChange={(e) => setForm({ ...form, isAnonymous: e.target.checked, staffId: e.target.checked ? "" : form.staffId })}
              />
              Anonymous (the reporter is not recorded)
            </label>
            {!form.isAnonymous && (
              <Field label="Raised by" error={fieldErrors.staffId}>
                <select name="staffId" disabled={!!editing} value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} className={`${inputCls} ${fieldErrors.staffId ? "border-rose-400" : "border-slate-200"}`}>
                  <option value="">Select a staff member</option>
                  {staffMembers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName}
                    </option>
                  ))}
                  {editing?.staffId && !staffMembers.some((s) => s.id === editing.staffId) && <option value={editing.staffId}>{editing.reporter}</option>}
                </select>
              </Field>
            )}
            <Field label="Subject / Description" error={fieldErrors.subject}>
              <textarea name="subject" rows={3} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={`${inputCls} ${fieldErrors.subject ? "border-rose-400" : "border-slate-200"}`} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Category" error={fieldErrors.category}>
                <select name="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={`${inputCls} border-slate-200`}>
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Severity" error={fieldErrors.severity}>
                <select name="severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className={`${inputCls} border-slate-200`}>
                  {SEVERITIES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="pt-2 flex justify-end gap-3">
              <button type="button" onClick={() => setFormOpen(false)} className="px-5 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl">
                Cancel
              </button>
              <button type="submit" disabled={isPending} className="px-5 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 disabled:opacity-60 rounded-xl">
                {isPending ? "Saving..." : editing ? "Save Changes" : "Log Grievance"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {action && (
        <Modal title={action.kind === "assign" ? "Assign Investigator" : action.kind === "resolve" ? "Resolve Grievance" : "Reopen Grievance"} onClose={() => setAction(null)}>
          <form onSubmit={submitAction} noValidate className="p-6 space-y-4">
            <p className="text-sm text-slate-600">{action.row.subject}</p>
            {action.kind === "assign" ? (
              <Field label="Investigator" error={actionError}>
                <select name="assignee" value={actionValue} onChange={(e) => setActionValue(e.target.value)} className={`${inputCls} ${actionError ? "border-rose-400" : "border-slate-200"}`}>
                  <option value="">Select a staff member</option>
                  {staffMembers
                    .filter((s) => s.id !== action.row.staffId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName}
                      </option>
                    ))}
                </select>
              </Field>
            ) : (
              <Field label={action.kind === "resolve" ? "Resolution note" : "Reason for reopening"} error={actionError}>
                <textarea name="note" rows={4} value={actionValue} onChange={(e) => setActionValue(e.target.value)} className={`${inputCls} ${actionError ? "border-rose-400" : "border-slate-200"}`} />
              </Field>
            )}
            <div className="pt-2 flex justify-end gap-3">
              <button type="button" onClick={() => setAction(null)} className="px-5 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl">
                Cancel
              </button>
              <button type="submit" disabled={isPending} className="px-5 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 disabled:opacity-60 rounded-xl">
                {isPending ? "Saving..." : action.kind === "assign" ? "Assign" : action.kind === "resolve" ? "Mark Resolved" : "Reopen"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Stat({ value, label, tone, last }: { value: number; label: string; tone: string; last?: boolean }) {
  return (
    <div className={`text-center px-4 ${last ? "" : "border-r border-slate-200"}`}>
      <p className={`text-2xl font-black ${tone}`}>{value}</p>
      <p className={`text-[10px] font-bold uppercase tracking-wider ${tone === "text-slate-800" ? "text-slate-400" : tone}`}>{label}</p>
    </div>
  );
}

function IconBtn({ title, onClick, tone, children }: { title: string; onClick: () => void; tone: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className={`p-2 rounded-lg transition-colors ${tone}`}>
      {children}
    </button>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center">
          <h3 className="text-lg font-bold text-slate-800">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-bold text-slate-700 mb-1">{label}</label>
      {children}
      {error && <p className="text-xs font-bold text-rose-600 mt-1">{error}</p>}
    </div>
  );
}
