"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarOff, CheckSquare, XSquare, Plus, Pencil, Trash2, Ban, Search } from "lucide-react";
import {
  getLeaveRequestsData,
  applyLeave,
  updateLeave,
  approveLeave,
  rejectLeave,
  cancelLeave,
  deleteLeave,
} from "@/app/actions/hr/attendance-leave";
import { LEAVE_TYPES, isTrackedLeave, parseDay, workingDays, fmtDay, todayString, notifyChanged } from "../_lib/shared";
import { Modal, Banner, ReasonModal, inputCls, labelCls, btnPrimary, btnGhost, deptLabel, statusBadge } from "../_lib/ui";

type Data = Awaited<ReturnType<typeof getLeaveRequestsData>>;
type Req = Data["requests"][number];
const FILTERS = ["Pending", "Approved", "Rejected", "Cancelled", "All"] as const;

export default function LeaveRequestsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("Pending");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<{ edit?: Req } | null>(null);
  const [reasonFor, setReasonFor] = useState<{ kind: "reject" | "cancel"; req: Req } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getLeaveRequestsData());
      setLoadErr(null);
    } catch (e) {
      console.error(e);
      setLoadErr("Could not load leave requests.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const after = async (text: string) => {
    setMsg({ ok: true, text });
    notifyChanged();
    await load();
  };

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.requests.filter(
      (r) => (filter === "All" || r.status === filter) && (!s || `${r.staffName} ${r.employeeNumber} ${r.type}`.toLowerCase().includes(s)),
    );
  }, [data, filter, q]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    data?.requests.forEach((r) => (c[r.status] = (c[r.status] ?? 0) + 1));
    return c;
  }, [data]);

  async function approve(r: Req) {
    setBusyId(r.id);
    setMsg(null);
    const res = await approveLeave(r.id);
    setBusyId(null);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    await after(`Approved ${r.days} day(s) of ${r.type} leave for ${r.staffName}.`);
  }
  async function remove(r: Req) {
    if (!window.confirm(`Delete this ${r.status.toLowerCase()} ${r.type} leave request for ${r.staffName}?`)) return;
    setBusyId(r.id);
    setMsg(null);
    const res = await deleteLeave(r.id);
    setBusyId(null);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    await after("Leave request deleted.");
  }

  return (
    <div className="space-y-6">
      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4 flex flex-col md:flex-row justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-xl text-sm font-bold ${filter === f ? "bg-primary-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
            >
              {f}
              {f !== "All" && <span className="ml-1 opacity-70">({counts[f] ?? 0})</span>}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className={`${inputCls} pl-9`} placeholder="Search staff or type" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search leave requests" />
          </div>
          <button className={btnPrimary} onClick={() => { setMsg(null); setForm({}); }}>
            <Plus className="w-4 h-4" /> Apply for Leave
          </button>
        </div>
      </div>

      <Banner msg={msg} />

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <h3 className="font-bold text-slate-800">{filter === "All" ? "All" : filter} Leave Requests</h3>
          <span className="bg-amber-100 text-amber-800 text-xs font-bold px-2.5 py-1 rounded-full">{counts.Pending ?? 0} Pending</span>
        </div>
        {loadErr ? (
          <p className="p-8 text-center text-sm font-bold text-rose-600">{loadErr}</p>
        ) : !data ? (
          <p className="p-8 text-center text-sm text-slate-500">Loading leave requests...</p>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center">
            <CalendarOff className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="font-bold text-slate-700">No {filter === "All" ? "" : filter.toLowerCase() + " "}leave requests</p>
            <p className="text-sm text-slate-500">Use "Apply for Leave" to record a request for a staff member.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {rows.map((r) => (
              <div key={r.id} className="p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-slate-50/50" data-leave-id={r.id}>
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 font-bold shrink-0 mt-1">
                    {r.staffName.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-800">
                      {r.staffName} <span className="text-xs font-medium text-slate-400">{r.employeeNumber} · {deptLabel(r.department)}</span>
                    </h4>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="text-xs font-bold text-primary-600 bg-primary-50 px-2 py-0.5 rounded">{r.type} Leave</span>
                      <span className="text-xs text-slate-500">
                        {r.days} working day(s) ({fmtDay(r.startDate)} - {fmtDay(r.endDate)})
                      </span>
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${statusBadge[r.status] ?? "bg-slate-100"}`}>{r.status}</span>
                    </div>
                    {r.reason && <p className="text-sm text-slate-500 mt-2">{r.reason}</p>}
                    <p className="text-[11px] text-slate-400 mt-1">
                      {r.appliedBy ? `Added by ${r.appliedBy} · ` : ""}
                      {fmtDay(r.appliedAt)}
                      {r.decidedBy && r.status !== "Pending" && ` · ${r.status} by ${r.decidedBy} on ${fmtDay(r.decidedAt!)}`}
                      {r.decisionNote && r.status !== "Pending" && ` · "${r.decisionNote}"`}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.status === "Pending" && (
                    <>
                      <button disabled={busyId === r.id} onClick={() => approve(r)} className="flex items-center gap-1 px-3 py-2 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 disabled:opacity-50 rounded-lg text-sm font-bold">
                        <CheckSquare className="w-4 h-4" /> {busyId === r.id ? "Saving..." : "Approve"}
                      </button>
                      <button disabled={busyId === r.id} onClick={() => { setMsg(null); setReasonFor({ kind: "reject", req: r }); }} className="flex items-center gap-1 px-3 py-2 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-50 rounded-lg text-sm font-bold">
                        <XSquare className="w-4 h-4" /> Reject
                      </button>
                      <button disabled={busyId === r.id} onClick={() => { setMsg(null); setForm({ edit: r }); }} className="flex items-center gap-1 px-3 py-2 bg-slate-50 text-slate-600 hover:bg-slate-100 disabled:opacity-50 rounded-lg text-sm font-bold" aria-label="Edit request">
                        <Pencil className="w-4 h-4" /> Edit
                      </button>
                    </>
                  )}
                  {(r.status === "Pending" || r.status === "Approved") && (
                    <button disabled={busyId === r.id} onClick={() => { setMsg(null); setReasonFor({ kind: "cancel", req: r }); }} className="flex items-center gap-1 px-3 py-2 bg-slate-50 text-slate-600 hover:bg-slate-100 disabled:opacity-50 rounded-lg text-sm font-bold">
                      <Ban className="w-4 h-4" /> Cancel
                    </button>
                  )}
                  {r.status !== "Approved" && (
                    <button disabled={busyId === r.id} onClick={() => remove(r)} className="flex items-center gap-1 px-3 py-2 bg-slate-50 text-rose-600 hover:bg-rose-50 disabled:opacity-50 rounded-lg text-sm font-bold" aria-label="Delete request">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {form && data && (
        <LeaveForm
          data={data}
          edit={form.edit}
          onClose={() => setForm(null)}
          onSaved={async (text) => { setForm(null); await after(text); }}
        />
      )}
      {reasonFor && (
        <ReasonModal
          title={reasonFor.kind === "reject" ? `Reject leave for ${reasonFor.req.staffName}` : `Cancel leave for ${reasonFor.req.staffName}`}
          label={reasonFor.kind === "reject" ? "Reason for rejecting (shown on the request)" : reasonFor.req.status === "Approved" ? "Reason for cancelling (the days go back to the balance)" : "Reason for cancelling"}
          confirmLabel={reasonFor.kind === "reject" ? "Reject request" : "Cancel leave"}
          onClose={() => setReasonFor(null)}
          onConfirm={async (reason) => {
            const r = reasonFor.req;
            const res = reasonFor.kind === "reject" ? await rejectLeave(r.id, reason) : await cancelLeave(r.id, reason);
            if (!res.ok) return res.error;
            setReasonFor(null);
            await after(reasonFor.kind === "reject" ? `Rejected ${r.staffName}'s ${r.type} leave.` : `Cancelled ${r.staffName}'s ${r.type} leave.`);
            return null;
          }}
        />
      )}
    </div>
  );
}

function LeaveForm({ data, edit, onClose, onSaved }: { data: Data; edit?: Req; onClose: () => void; onSaved: (text: string) => Promise<void> }) {
  const [f, setF] = useState({
    staffId: edit?.staffId ?? "",
    type: edit?.type ?? "Annual",
    startDate: edit?.startDate ?? todayString(),
    endDate: edit?.endDate ?? todayString(),
    reason: edit?.reason ?? "",
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const s = parseDay(f.startDate);
  const e = parseDay(f.endDate);
  const days = s && e && e >= s ? workingDays(s, e) : 0;
  const bal = data.balances.find((b) => b.staffId === f.staffId && b.type === f.type);

  async function submit() {
    const v: Record<string, string> = {};
    if (!f.staffId) v.staffId = "Choose a staff member.";
    if (!s) v.startDate = "Enter a start date.";
    if (!e) v.endDate = "Enter an end date.";
    else if (s && e < s) v.endDate = "End date cannot be before the start date.";
    else if (s && days === 0) v.endDate = "The dates contain no working days.";
    setErrs(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setErr(null);
    const res = edit ? await updateLeave(edit.id, f) : await applyLeave(f);
    setBusy(false);
    if (!res.ok) return setErr(res.error);
    const name = data.staff.find((x) => x.id === f.staffId)?.name ?? "staff member";
    await onSaved(edit ? `Updated the leave request for ${name}.` : `Leave request submitted for ${name} (${days} working day(s)).`);
  }

  return (
    <Modal title={edit ? "Edit Leave Request" : "Apply for Leave"} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className={labelCls} htmlFor="lv-staff">Staff member</label>
          <select id="lv-staff" className={inputCls} value={f.staffId} onChange={set("staffId")}>
            <option value="">Select staff...</option>
            {data.staff.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.employeeNumber})</option>
            ))}
          </select>
          {errs.staffId && <p className="text-xs font-bold text-rose-600 mt-1">{errs.staffId}</p>}
        </div>
        <div>
          <label className={labelCls} htmlFor="lv-type">Leave type</label>
          <select id="lv-type" className={inputCls} value={f.type} onChange={set("type")}>
            {LEAVE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.value}{t.tracked ? "" : " (not deducted)"}</option>
            ))}
          </select>
          {f.staffId && isTrackedLeave(f.type) && (
            <p className={`text-xs mt-1 font-bold ${bal ? "text-slate-500" : "text-amber-600"}`}>
              {bal ? `${bal.remaining} day(s) remaining` : `No ${f.type} entitlement set for this staff member yet (set it on Leave Balances).`}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="lv-start">Start date</label>
            <input id="lv-start" type="date" className={inputCls} value={f.startDate} onChange={set("startDate")} />
            {errs.startDate && <p className="text-xs font-bold text-rose-600 mt-1">{errs.startDate}</p>}
          </div>
          <div>
            <label className={labelCls} htmlFor="lv-end">End date</label>
            <input id="lv-end" type="date" className={inputCls} value={f.endDate} min={f.startDate} onChange={set("endDate")} />
            {errs.endDate && <p className="text-xs font-bold text-rose-600 mt-1">{errs.endDate}</p>}
          </div>
        </div>
        <p className="text-xs font-bold text-slate-500">{days} working day(s), weekends excluded</p>
        <div>
          <label className={labelCls} htmlFor="lv-reason">Reason (optional)</label>
          <textarea id="lv-reason" className={inputCls} rows={2} maxLength={500} value={f.reason} onChange={set("reason")} />
        </div>
        {err && <p role="alert" className="text-sm font-bold text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button className={btnGhost} onClick={onClose} disabled={busy}>Close</button>
          <button className={btnPrimary} onClick={submit} disabled={busy}>{busy ? "Saving..." : edit ? "Save changes" : "Submit request"}</button>
        </div>
      </div>
    </Modal>
  );
}
