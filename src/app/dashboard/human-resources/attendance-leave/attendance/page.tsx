"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, Search, CheckCircle2, XCircle, Eraser } from "lucide-react";
import { getStaffAttendanceDay, recordStaffAttendance, deleteTimesheet } from "@/app/actions/hr/attendance-leave";
import { todayString, fmtDay, notifyChanged } from "../_lib/shared";
import { Banner, inputCls, deptLabel, statusBadge } from "../_lib/ui";

type Data = Awaited<ReturnType<typeof getStaffAttendanceDay>>;
type Row = Data["rows"][number];
const STATUSES = ["All", "Present", "Absent", "On leave", "On timesheet", "Not recorded"] as const;

export default function AttendancePage() {
  const [date, setDate] = useState(todayString());
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [dept, setDept] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [hours, setHours] = useState<Record<string, string>>({});

  const load = useCallback(async (d: string) => {
    setLoading(true);
    try {
      const r = await getStaffAttendanceDay(d);
      setData(r);
      setHours(Object.fromEntries(r.rows.map((x) => [x.staffId, x.hours && x.singleDay ? String(x.hours) : "8"])));
      setLoadErr(null);
    } catch (e) {
      console.error(e);
      setLoadErr("Could not load attendance for this date.");
    }
    setLoading(false);
  }, []);
  useEffect(() => { load(date); }, [date, load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    data?.rows.filter((r) => !dept || r.department === dept).forEach((r) => (c[r.status] = (c[r.status] ?? 0) + 1));
    return c;
  }, [data, dept]);
  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.rows.filter(
      (r) => (!dept || r.department === dept) && (status === "All" || r.status === status) && (!s || `${r.name} ${r.employeeNumber}`.toLowerCase().includes(s)),
    );
  }, [data, dept, status, q]);

  const future = date > todayString();

  async function mark(r: Row, present: boolean) {
    setBusyId(r.staffId);
    setMsg(null);
    const res = await recordStaffAttendance({ staffId: r.staffId, date, present, hours: Number(hours[r.staffId] ?? 8) });
    setBusyId(null);
    if (!res.ok) return setMsg({ ok: false, text: `${r.name}: ${res.error}` });
    setMsg({ ok: true, text: `${r.name} marked ${present ? "present" : "absent"} for ${fmtDay(date)}.` });
    notifyChanged();
    await load(date);
  }
  async function clear(r: Row) {
    if (!r.entryId || !window.confirm(`Clear ${r.name}'s attendance for ${fmtDay(date)}?`)) return;
    setBusyId(r.staffId);
    setMsg(null);
    const res = await deleteTimesheet(r.entryId);
    setBusyId(null);
    if (!res.ok) return setMsg({ ok: false, text: `${r.name}: ${res.error}` });
    setMsg({ ok: true, text: `Cleared ${r.name}'s attendance for ${fmtDay(date)}.` });
    notifyChanged();
    await load(date);
  }

  return (
    <div className="space-y-6">
      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4 flex flex-col md:flex-row justify-between items-center gap-3">
        <div className="flex items-center gap-2 w-full md:w-auto">
          <input type="date" aria-label="Attendance date" className={`${inputCls} w-auto cursor-pointer`} value={date} max={todayString()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          {data?.weekend && <span className="text-xs font-bold text-amber-600">Weekend</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className={`${inputCls} pl-9`} placeholder="Search staff" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search staff" />
          </div>
          <select className={`${inputCls} w-auto font-bold`} value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department">
            <option value="">All Departments</option>
            {["ACADEMICS", "ADMINISTRATION", "TRANSPORT", "KITCHEN", "SUPPORT"].map((d) => <option key={d} value={d}>{deptLabel(d)}</option>)}
          </select>
          <select className={`${inputCls} w-auto font-bold`} value={status} onChange={(e) => setStatus(e.target.value as (typeof STATUSES)[number])} aria-label="Status filter">
            {STATUSES.map((s) => <option key={s} value={s}>{s === "All" ? "All statuses" : s}</option>)}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {STATUSES.filter((s) => s !== "All").map((s) => (
          <button key={s} onClick={() => setStatus(status === s ? "All" : s)} className={`text-left bg-white/80 rounded-2xl border p-4 ${status === s ? "border-primary-900" : "border-slate-200/80"}`}>
            <p className="text-2xl font-black text-slate-800">{data ? counts[s] ?? 0 : "..."}</p>
            <p className="text-xs font-bold text-slate-500">{s}</p>
          </button>
        ))}
      </div>

      <Banner msg={msg} />

      {loadErr ? (
        <p className="p-8 text-center text-sm font-bold text-rose-600">{loadErr}</p>
      ) : !data || (loading && !data) ? (
        <p className="p-8 text-center text-sm text-slate-500">Loading attendance...</p>
      ) : rows.length === 0 ? (
        <div className="bg-white/80 rounded-3xl border border-slate-200/80 p-10 text-center">
          <Clock className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="font-bold text-slate-700">No staff match these filters</p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 ${loading ? "opacity-60" : ""}`}>
          {rows.map((r) => {
            const locked = r.status === "On leave" || r.status === "On timesheet" || (r.singleDay && r.entryStatus !== "Draft" && r.entryStatus !== "Rejected" && !!r.entryStatus);
            const busy = busyId === r.staffId;
            return (
              <div key={r.staffId} data-staff-id={r.staffId} className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-5">
                <div className="flex justify-between items-start mb-3 gap-2">
                  <div className="flex gap-3">
                    <div className="w-11 h-11 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 font-bold shrink-0">
                      {r.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-800">{r.name}</h3>
                      <p className="text-xs font-bold text-slate-500">{r.jobTitle} · {deptLabel(r.department)}</p>
                    </div>
                  </div>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${statusBadge[r.status]}`}>{r.status}</span>
                </div>
                <div className="text-xs text-slate-500 min-h-[18px]">
                  {r.status === "On leave" && <>{r.leaveType} leave ({r.leaveRange})</>}
                  {(r.status === "Present" || r.status === "On timesheet") && <>{r.hours} h{r.overtime ? ` + ${r.overtime} h overtime` : ""} · {r.entryStatus}</>}
                  {r.status === "Absent" && <>Marked absent · {r.entryStatus}</>}
                  {r.recordedBy && r.status !== "On leave" && <> · by {r.recordedBy}</>}
                  {r.pendingLeave && <span className="text-amber-600 font-bold"> Pending {r.pendingLeave} leave request</span>}
                </div>
                <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-100">
                  {locked || future ? (
                    <p className="text-xs text-slate-400">
                      {future ? "Future date" : r.status === "On leave" ? "On approved leave" : r.status === "On timesheet" ? "Covered by a period timesheet" : `Entry ${r.entryStatus?.toLowerCase()} - edit on Timesheets`}
                    </p>
                  ) : (
                    <>
                      <input
                        type="number" min={0.5} max={24} step={0.5}
                        aria-label={`Hours for ${r.name}`}
                        className="w-16 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                        value={hours[r.staffId] ?? "8"}
                        onChange={(e) => setHours({ ...hours, [r.staffId]: e.target.value })}
                      />
                      <span className="text-xs text-slate-400">h</span>
                      <button disabled={busy} onClick={() => mark(r, true)} className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 rounded-lg text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {busy ? "Saving..." : "Present"}
                      </button>
                      <button disabled={busy} onClick={() => mark(r, false)} className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50 rounded-lg text-xs font-bold">
                        <XCircle className="w-3.5 h-3.5" /> Absent
                      </button>
                      {r.entryId && r.singleDay && (
                        <button disabled={busy} onClick={() => clear(r)} className="ml-auto p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-50" aria-label={`Clear attendance for ${r.name}`}>
                          <Eraser className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-xs text-slate-400">Daily entries are saved as one-day draft timesheets and flow into the Timesheets tab for approval. Approved leave shows as "On leave".</p>
    </div>
  );
}
