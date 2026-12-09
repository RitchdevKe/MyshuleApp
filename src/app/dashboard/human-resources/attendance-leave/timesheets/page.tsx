"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileClock, Plus, Pencil, Trash2, Send, CheckSquare, XSquare, Undo2, Search } from "lucide-react";
import { getTimesheetsData, saveTimesheet, setTimesheetStatus, deleteTimesheet } from "@/app/actions/hr/attendance-leave";
import { TIMESHEET_STATUSES, fmtDay, todayString, notifyChanged } from "../_lib/shared";
import { Modal, Banner, ReasonModal, inputCls, labelCls, btnPrimary, btnGhost, deptLabel, statusBadge } from "../_lib/ui";

type Data = Awaited<ReturnType<typeof getTimesheetsData>>;
type Row = Data["timesheets"][number];

export default function TimesheetsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("All");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<{ edit?: Row } | null>(null);
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getTimesheetsData());
      setLoadErr(null);
    } catch (e) {
      console.error(e);
      setLoadErr("Could not load timesheets.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const after = async (text: string) => { setMsg({ ok: true, text }); notifyChanged(); await load(); };

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.timesheets.filter((r) => (filter === "All" || r.status === filter) && (!s || `${r.staffName} ${r.employeeNumber}`.toLowerCase().includes(s)));
  }, [data, filter, q]);
  const sum = useMemo(() => {
    const t = { regular: 0, overtime: 0, submitted: 0, approved: 0 };
    rows.forEach((r) => { t.regular += r.regularHours; t.overtime += r.overtimeHours; if (r.status === "Submitted") t.submitted++; if (r.status === "Approved") t.approved++; });
    return t;
  }, [rows]);

  async function move(r: Row, status: string, label: string) {
    setBusyId(r.id);
    setMsg(null);
    const res = await setTimesheetStatus(r.id, status);
    setBusyId(null);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    await after(`${r.staffName}'s timesheet ${label}.`);
  }
  async function remove(r: Row) {
    if (!window.confirm(`Delete ${r.staffName}'s timesheet for ${fmtDay(r.periodStart)} - ${fmtDay(r.periodEnd)}?`)) return;
    setBusyId(r.id);
    setMsg(null);
    const res = await deleteTimesheet(r.id);
    setBusyId(null);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    await after("Timesheet deleted.");
  }

  const act = "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50";

  return (
    <div className="space-y-6">
      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4 flex flex-col md:flex-row justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {["All", ...TIMESHEET_STATUSES].map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-xl text-sm font-bold ${filter === f ? "bg-primary-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
              {f}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className={`${inputCls} pl-9`} placeholder="Search staff" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search timesheets" />
          </div>
          <button className={btnPrimary} onClick={() => { setMsg(null); setForm({}); }}>
            <Plus className="w-4 h-4" /> New Timesheet Entry
          </button>
        </div>
      </div>

      <Banner msg={msg} />

      {data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[["Regular hours", sum.regular.toFixed(1)], ["Overtime hours", sum.overtime.toFixed(1)], ["Awaiting approval", sum.submitted], ["Approved", sum.approved]].map(([l, v]) => (
            <div key={l} className="bg-white/80 rounded-2xl border border-slate-200/80 p-4">
              <p className="text-2xl font-black text-slate-800">{v}</p>
              <p className="text-xs font-bold text-slate-500">{l} ({filter.toLowerCase()})</p>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-x-auto">
        {loadErr ? (
          <p className="p-8 text-center text-sm font-bold text-rose-600">{loadErr}</p>
        ) : !data ? (
          <p className="p-8 text-center text-sm text-slate-500">Loading timesheets...</p>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center">
            <FileClock className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="font-bold text-slate-700">No {filter === "All" ? "" : filter.toLowerCase() + " "}timesheets</p>
            <p className="text-sm text-slate-500">Add a timesheet entry, or log daily attendance on the Attendance tab.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-black text-slate-500 uppercase">
              <tr>
                <th className="text-left p-3">Staff</th>
                <th className="text-left p-3">Period</th>
                <th className="text-right p-3">Regular</th>
                <th className="text-right p-3">Overtime</th>
                <th className="p-3">Status</th>
                <th className="text-right p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} data-ts-id={r.id} className="hover:bg-slate-50/50">
                  <td className="p-3">
                    <p className="font-bold text-slate-800">{r.staffName}</p>
                    <p className="text-[11px] text-slate-400">{r.employeeNumber} · {deptLabel(r.department)}{r.addedBy ? ` · Added by ${r.addedBy}` : ""}</p>
                  </td>
                  <td className="p-3 text-slate-600">{r.periodStart === r.periodEnd ? fmtDay(r.periodStart) : `${fmtDay(r.periodStart)} - ${fmtDay(r.periodEnd)}`}</td>
                  <td className="p-3 text-right font-bold">{r.regularHours}</td>
                  <td className="p-3 text-right">{r.overtimeHours}</td>
                  <td className="p-3 text-center"><span className={`text-xs font-bold px-2 py-0.5 rounded-full ${statusBadge[r.status] ?? "bg-slate-100"}`}>{r.status}</span></td>
                  <td className="p-3">
                    <div className="flex justify-end flex-wrap gap-1">
                      {(r.status === "Draft" || r.status === "Rejected") && (
                        <>
                          <button disabled={busyId === r.id} className={`${act} bg-indigo-50 text-indigo-700`} onClick={() => move(r, "Submitted", "submitted for approval")}><Send className="w-3.5 h-3.5" /> Submit</button>
                          <button disabled={busyId === r.id} className={`${act} bg-slate-50 text-slate-700`} onClick={() => { setMsg(null); setForm({ edit: r }); }}><Pencil className="w-3.5 h-3.5" /> Edit</button>
                          <button disabled={busyId === r.id} className={`${act} bg-slate-50 text-rose-600`} onClick={() => remove(r)} aria-label="Delete timesheet"><Trash2 className="w-3.5 h-3.5" /></button>
                        </>
                      )}
                      {r.status === "Submitted" && (
                        <>
                          <button disabled={busyId === r.id} className={`${act} bg-emerald-50 text-emerald-700`} onClick={() => move(r, "Approved", "approved")}><CheckSquare className="w-3.5 h-3.5" /> {busyId === r.id ? "Saving..." : "Approve"}</button>
                          <button disabled={busyId === r.id} className={`${act} bg-rose-50 text-rose-700`} onClick={() => { setMsg(null); setRejecting(r); }}><XSquare className="w-3.5 h-3.5" /> Reject</button>
                          <button disabled={busyId === r.id} className={`${act} bg-slate-50 text-slate-700`} onClick={() => move(r, "Draft", "recalled to draft")}><Undo2 className="w-3.5 h-3.5" /> Recall</button>
                        </>
                      )}
                      {r.status === "Approved" && (
                        <button disabled={busyId === r.id} className={`${act} bg-slate-50 text-slate-700`} onClick={() => window.confirm("Reopen this approved timesheet as a draft?") && move(r, "Draft", "reopened as draft")}><Undo2 className="w-3.5 h-3.5" /> Reopen</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {form && data && <TimesheetForm data={data} edit={form.edit} onClose={() => setForm(null)} onSaved={async (t) => { setForm(null); await after(t); }} />}
      {rejecting && (
        <ReasonModal
          title={`Reject ${rejecting.staffName}'s timesheet`}
          label="Reason for rejecting"
          confirmLabel="Reject timesheet"
          onClose={() => setRejecting(null)}
          onConfirm={async (reason) => {
            const res = await setTimesheetStatus(rejecting.id, "Rejected", reason);
            if (!res.ok) return res.error;
            const n = rejecting.staffName;
            setRejecting(null);
            await after(`${n}'s timesheet rejected.`);
            return null;
          }}
        />
      )}
    </div>
  );
}

function TimesheetForm({ data, edit, onClose, onSaved }: { data: Data; edit?: Row; onClose: () => void; onSaved: (t: string) => Promise<void> }) {
  const [f, setF] = useState({
    staffId: edit?.staffId ?? "",
    periodStart: edit?.periodStart ?? todayString(),
    periodEnd: edit?.periodEnd ?? todayString(),
    regularHours: String(edit?.regularHours ?? 8),
    overtimeHours: String(edit?.overtimeHours ?? 0),
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const v: Record<string, string> = {};
    if (!f.staffId) v.staffId = "Choose a staff member.";
    if (!f.periodStart) v.periodStart = "Enter a start date.";
    if (!f.periodEnd) v.periodEnd = "Enter an end date.";
    else if (f.periodStart && f.periodEnd < f.periodStart) v.periodEnd = "End cannot be before start.";
    const reg = Number(f.regularHours), ot = Number(f.overtimeHours);
    if (f.regularHours === "" || !Number.isFinite(reg) || reg < 0) v.regularHours = "Enter 0 or more hours.";
    if (f.overtimeHours === "" || !Number.isFinite(ot) || ot < 0) v.overtimeHours = "Enter 0 or more hours.";
    setErrs(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setErr(null);
    const res = await saveTimesheet({ id: edit?.id, staffId: f.staffId, periodStart: f.periodStart, periodEnd: f.periodEnd, regularHours: reg, overtimeHours: ot });
    setBusy(false);
    if (!res.ok) return setErr(res.error);
    const name = data.staff.find((s) => s.id === f.staffId)?.name ?? "staff member";
    await onSaved(edit ? `Timesheet for ${name} updated.` : `Timesheet for ${name} saved as draft.`);
  }

  const E = ({ k }: { k: string }) => (errs[k] ? <p className="text-xs font-bold text-rose-600 mt-1">{errs[k]}</p> : null);
  return (
    <Modal title={edit ? "Edit Timesheet" : "New Timesheet Entry"} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className={labelCls} htmlFor="ts-staff">Staff member</label>
          <select id="ts-staff" className={inputCls} value={f.staffId} onChange={set("staffId")}>
            <option value="">Select staff...</option>
            {data.staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.employeeNumber})</option>)}
          </select>
          <E k="staffId" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls} htmlFor="ts-start">Period start</label><input id="ts-start" type="date" className={inputCls} value={f.periodStart} onChange={set("periodStart")} /><E k="periodStart" /></div>
          <div><label className={labelCls} htmlFor="ts-end">Period end</label><input id="ts-end" type="date" className={inputCls} value={f.periodEnd} min={f.periodStart} onChange={set("periodEnd")} /><E k="periodEnd" /></div>
          <div><label className={labelCls} htmlFor="ts-reg">Regular hours</label><input id="ts-reg" type="number" min={0} step={0.5} className={inputCls} value={f.regularHours} onChange={set("regularHours")} /><E k="regularHours" /></div>
          <div><label className={labelCls} htmlFor="ts-ot">Overtime hours</label><input id="ts-ot" type="number" min={0} step={0.5} className={inputCls} value={f.overtimeHours} onChange={set("overtimeHours")} /><E k="overtimeHours" /></div>
        </div>
        {err && <p role="alert" className="text-sm font-bold text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button className={btnGhost} onClick={onClose} disabled={busy}>Close</button>
          <button className={btnPrimary} onClick={submit} disabled={busy}>{busy ? "Saving..." : edit ? "Save changes" : "Save draft"}</button>
        </div>
      </div>
    </Modal>
  );
}
