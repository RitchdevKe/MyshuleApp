"use client";

import React, { useMemo, useRef, useState, useTransition } from "react";
import { Search, Scale, AlertOctagon, ShieldAlert, AlertTriangle, Edit, Trash2, X, CheckCircle2, AlertCircle, RefreshCw } from "lucide-react";
import { createDisciplinaryAction, updateDisciplinaryAction, changeDisciplinaryStatus, deleteDisciplinaryAction } from "./actions";

export type DisciplinaryRow = {
  id: string;
  staffId: string;
  staffName: string;
  employeeNumber: string;
  offense: string;
  action: string;
  status: string;
  date: string;
  addedBy: string | null;
  lastReason: string | null;
};
type StaffOption = { id: string; firstName: string; lastName: string; employeeNumber: string };

const SANCTIONS = ["Verbal Warning", "Written Warning", "Final Written Warning", "Suspension (1 Day)", "Suspension (3 Days)", "Suspension (1 Week)", "Demotion", "Termination"];
const STATUSES = ["Active", "Appealed", "Served", "Expired", "Withdrawn"];
const TRANSITIONS: Record<string, string[]> = {
  Active: ["Served", "Expired", "Appealed", "Withdrawn"],
  Appealed: ["Active", "Served", "Withdrawn"],
  Served: ["Active"],
  Expired: ["Active"],
  Withdrawn: ["Active"],
};
const today = () => new Date().toISOString().split("T")[0];
const inputCls = "w-full px-4 py-2 bg-slate-50 border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500";

export default function DisciplinaryClient({ initialRows, staffList }: { initialRows: DisciplinaryRow[]; staffList: StaffOption[] }) {
  const [rows, setRows] = useState(initialRows);
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [modal, setModal] = useState<null | { mode: "create" | "edit"; row?: DisciplinaryRow }>(null);
  const [form, setForm] = useState({ staffId: "", offense: "", action: "", date: today() });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");

  const [statusModal, setStatusModal] = useState<null | { row: DisciplinaryRow; mode: "status" | "delete" }>(null);
  const [nextStatus, setNextStatus] = useState("");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (statusFilter === "All" || r.status === statusFilter) &&
        (!q || r.staffName.toLowerCase().includes(q) || r.employeeNumber.toLowerCase().includes(q) || r.offense.toLowerCase().includes(q)),
    );
  }, [rows, search, statusFilter]);

  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 6000);
  };

  const openForm = (row?: DisciplinaryRow) => {
    setFieldErrors({});
    setFormError("");
    if (row) {
      setForm({ staffId: row.staffId, offense: row.offense, action: row.action, date: row.date.split("T")[0] });
      setModal({ mode: "edit", row });
    } else {
      setForm({ staffId: "", offense: "", action: "", date: today() });
      setModal({ mode: "create" });
    }
  };

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError("");
    startTransition(async () => {
      if (modal?.mode === "edit" && modal.row) {
        const id = modal.row.id;
        const res = await updateDisciplinaryAction(id, form);
        if (!res.success) {
          setFormError(res.error);
          setFieldErrors(res.fieldErrors ?? {});
          return;
        }
        setRows((list) => list.map((r) => (r.id === id ? { ...r, offense: form.offense.trim(), action: form.action, date: new Date(form.date).toISOString() } : r)));
        flash(true, "Disciplinary record updated.");
      } else {
        const res = await createDisciplinaryAction(form);
        if (!res.success) {
          setFormError(res.error);
          setFieldErrors(res.fieldErrors ?? {});
          return;
        }
        const s = staffList.find((x) => x.id === form.staffId)!;
        setRows((list) => [
          {
            id: res.data!.id,
            staffId: s.id,
            staffName: `${s.firstName} ${s.lastName}`,
            employeeNumber: s.employeeNumber,
            offense: form.offense.trim(),
            action: form.action,
            status: "Active",
            date: new Date(form.date).toISOString(),
            addedBy: "You",
            lastReason: null,
          },
          ...list,
        ]);
        flash(true, `Infraction logged for ${s.firstName} ${s.lastName}.`);
      }
      setModal(null);
    });
  };

  const openStatus = (row: DisciplinaryRow, mode: "status" | "delete") => {
    setStatusModal({ row, mode });
    setNextStatus(mode === "status" ? (TRANSITIONS[row.status] ?? ["Active"])[0] : "");
    setReason("");
    setReasonError("");
  };

  const submitStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModal) return;
    const { row, mode } = statusModal;
    if (reason.trim().length < 5) return setReasonError("Give a reason (at least 5 characters).");
    startTransition(async () => {
      if (mode === "delete") {
        const res = await deleteDisciplinaryAction(row.id, reason);
        if (!res.success) return setReasonError(res.error);
        setRows((list) => list.filter((r) => r.id !== row.id));
        flash(true, "Disciplinary record deleted.");
      } else {
        const res = await changeDisciplinaryStatus(row.id, nextStatus, reason);
        if (!res.success) return setReasonError(res.error);
        setRows((list) => list.map((r) => (r.id === row.id ? { ...r, status: nextStatus, lastReason: reason.trim() } : r)));
        flash(true, `Status changed to ${nextStatus}.`);
      }
      setStatusModal(null);
    });
  };

  const count = (s: string) => rows.filter((r) => r.status === s).length;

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
            <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl hidden md:block">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-800">Staff Disciplinary Actions</h2>
              <p className="text-sm font-medium text-slate-500">
                {count("Active")} active · {count("Appealed")} on appeal · {rows.length} total. Every status change is recorded with a reason.
              </p>
            </div>
          </div>
          <button onClick={() => openForm()} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20">
            <AlertOctagon className="w-4 h-4" />
            Log Infraction
          </button>
        </div>

        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by employee, number or offense..."
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-900 cursor-pointer"
          >
            <option value="All">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-medium">{rows.length === 0 ? "No disciplinary records yet." : "No records match your search or filter."}</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50">
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Date</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Employee</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Offense / Infraction</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Issued Action</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <tr key={r.id} data-row={r.offense} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-4 px-6">
                      <span className="font-bold text-slate-700 text-sm">{new Date(r.date).toLocaleDateString("en-KE")}</span>
                      {r.addedBy && <p className="text-[10px] font-bold text-slate-400 mt-0.5">by {r.addedBy}</p>}
                    </td>
                    <td className="py-4 px-6">
                      <span className="font-bold text-slate-800 text-sm">{r.staffName}</span>
                      <p className="text-[10px] font-bold text-slate-400">{r.employeeNumber}</p>
                    </td>
                    <td className="py-4 px-6">
                      <p className="font-bold text-slate-800 text-sm">{r.offense}</p>
                    </td>
                    <td className="py-4 px-6">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-1 text-[10px] font-black uppercase tracking-wider rounded-md ${
                          r.action.includes("Suspension") || r.action === "Termination" ? "bg-rose-50 text-rose-600" : r.action.includes("Written") ? "bg-amber-50 text-amber-600" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {(r.action.includes("Suspension") || r.action === "Termination") && <ShieldAlert className="w-3 h-3" />}
                        {r.action.includes("Written") && <AlertTriangle className="w-3 h-3" />}
                        {r.action}
                      </span>
                    </td>
                    <td className="py-4 px-6">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg ${
                          r.status === "Active" ? "bg-rose-50 text-rose-600" : r.status === "Appealed" ? "bg-amber-50 text-amber-600" : r.status === "Served" ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {r.status}
                      </span>
                      {r.lastReason && <p className="text-[10px] text-slate-400 mt-1 max-w-[180px] truncate" title={r.lastReason}>Reason: {r.lastReason}</p>}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => openStatus(r, "status")} className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors" title="Change status" aria-label="Change status">
                          <RefreshCw className="w-4 h-4" />
                        </button>
                        <button onClick={() => openForm(r)} className="p-2 text-primary-600 hover:bg-primary-50 rounded-lg transition-colors" title="Edit record" aria-label="Edit record">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button onClick={() => openStatus(r, "delete")} className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" title="Delete record" aria-label="Delete record">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-800">{modal.mode === "edit" ? "Edit Infraction" : "Log Infraction"}</h3>
              <button onClick={() => setModal(null)} className="text-slate-400 hover:text-slate-600" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submitForm} noValidate className="p-6 space-y-4">
              {formError && <p className="text-sm font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">{formError}</p>}
              <Field label="Staff Member" error={fieldErrors.staffId}>
                <select name="staffId" disabled={modal.mode === "edit"} value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} className={`${inputCls} ${fieldErrors.staffId ? "border-rose-400" : "border-slate-200"}`}>
                  <option value="">Select a staff member</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.employeeNumber})
                    </option>
                  ))}
                  {modal.mode === "edit" && modal.row && !staffList.some((s) => s.id === modal.row!.staffId) && <option value={modal.row.staffId}>{modal.row.staffName}</option>}
                </select>
              </Field>
              <Field label="Offense / Infraction" error={fieldErrors.offense}>
                <input name="offense" type="text" value={form.offense} onChange={(e) => setForm({ ...form, offense: e.target.value })} placeholder="e.g. Unauthorized absence on 3 Dec" className={`${inputCls} ${fieldErrors.offense ? "border-rose-400" : "border-slate-200"}`} />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Issued Action" error={fieldErrors.action}>
                  <select name="action" value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} className={`${inputCls} ${fieldErrors.action ? "border-rose-400" : "border-slate-200"}`}>
                    <option value="">Select action</option>
                    {SANCTIONS.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Date" error={fieldErrors.date}>
                  <input name="date" type="date" max={today()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={`${inputCls} ${fieldErrors.date ? "border-rose-400" : "border-slate-200"}`} />
                </Field>
              </div>
              {modal.mode === "create" && <p className="text-xs text-slate-500">New records start as Active. Use the status button to mark them Served, Expired, Appealed or Withdrawn.</p>}
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setModal(null)} className="px-5 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={isPending} className="px-5 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 disabled:opacity-60 rounded-xl transition-colors shadow-sm">
                  {isPending ? "Saving..." : modal.mode === "edit" ? "Update Record" : "Log Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {statusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-800">{statusModal.mode === "delete" ? "Delete Record" : "Change Status"}</h3>
              <button onClick={() => setStatusModal(null)} className="text-slate-400 hover:text-slate-600" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submitStatus} noValidate className="p-6 space-y-4">
              <p className="text-sm text-slate-600">
                <span className="font-bold">{statusModal.row.staffName}</span>: {statusModal.row.action} ({statusModal.row.status})
              </p>
              {statusModal.mode === "status" ? (
                <Field label="New status">
                  <select name="nextStatus" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} className={`${inputCls} border-slate-200`}>
                    {(TRANSITIONS[statusModal.row.status] ?? ["Active"]).map((s) => (
                      <option key={s} value={s}>
                        {s === "Active" && statusModal.row.status !== "Appealed" ? "Active (reopen)" : s}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <p className="text-sm font-bold text-rose-600">This permanently removes the record. Prefer &quot;Withdrawn&quot; unless it was logged in error.</p>
              )}
              <Field label="Reason" error={reasonError}>
                <textarea name="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputCls} ${reasonError ? "border-rose-400" : "border-slate-200"}`} />
              </Field>
              <div className="pt-2 flex justify-end gap-3">
                <button type="button" onClick={() => setStatusModal(null)} className="px-5 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl">
                  Cancel
                </button>
                <button type="submit" disabled={isPending} className={`px-5 py-2 text-sm font-bold text-white rounded-xl disabled:opacity-60 ${statusModal.mode === "delete" ? "bg-rose-600 hover:bg-rose-700" : "bg-primary-900 hover:bg-primary-800"}`}>
                  {isPending ? "Saving..." : statusModal.mode === "delete" ? "Delete" : "Save Status"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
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
