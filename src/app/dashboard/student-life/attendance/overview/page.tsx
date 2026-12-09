import React from "react";
import Link from "next/link";
import { getAttendanceOverview } from "@/app/actions/student-life/attendance";
import ExceptionsList from "./ExceptionsList";

const barColor = (p: number | null) => (p === null ? "bg-slate-300" : p >= 95 ? "bg-emerald-500" : p >= 90 ? "bg-emerald-400" : p >= 80 ? "bg-amber-400" : "bg-rose-400");

export default async function AttendanceOverviewTab() {
  const res = await getAttendanceOverview();
  if (!res.success) {
    return (
      <div className="p-6">
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-600 p-4 rounded-xl font-bold">{res.error}</div>
      </div>
    );
  }
  const d = res.data;
  const nothingToday = d.present + d.absent + d.late + d.excused === 0;

  return (
    <div className="p-6">
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-8">
        <div className="col-span-1 md:col-span-2 bg-gradient-to-br from-indigo-500 to-indigo-700 text-white p-6 rounded-3xl shadow-lg shadow-indigo-600/20 border border-indigo-400/30 flex flex-col justify-center relative overflow-hidden">
          <div className="text-5xl font-black mb-2 tracking-tight">{d.todayPct === null ? "—" : `${d.todayPct}%`}</div>
          <div className="text-sm font-bold uppercase tracking-wider text-indigo-100">Today&apos;s Attendance</div>
          <div className="text-xs font-bold text-indigo-100/80 mt-2">
            Roll call taken in {d.streamsTaken} of {d.streamCount} streams today.{" "}
            {d.streamsTaken < d.streamCount && (
              <Link href="/dashboard/student-life/attendance/daily" className="underline hover:text-white">Take roll call</Link>
            )}
          </div>
        </div>
        {[
          { label: "Present", value: d.present, cls: "text-emerald-600" },
          { label: "Absent", value: d.absent, cls: "text-rose-600" },
          { label: "Late", value: d.late, cls: "text-amber-500" },
        ].map(c => (
          <div key={c.label} className="bg-white/60 backdrop-blur-md border border-white p-6 rounded-3xl shadow-sm text-center flex flex-col items-center justify-center">
            <div className={`text-4xl font-black mb-2 ${c.cls}`}>{c.value.toLocaleString()}</div>
            <div className="text-xs font-black text-slate-500 uppercase tracking-wider">{c.label} today</div>
          </div>
        ))}
      </div>
      {nothingToday && (
        <p className="-mt-4 mb-6 text-sm font-bold text-slate-500">No roll calls have been recorded for today ({d.today}) yet.</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white/40 backdrop-blur-md rounded-3xl p-6 border border-white/60 shadow-sm">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-1">Attendance by Class</h3>
          <p className="text-xs font-bold text-slate-400 mb-5">{d.termName ? `${d.termName}, present or late` : "No academic term set up"}</p>
          {d.byClass.length === 0 ? (
            <p className="text-sm font-bold text-slate-400">No roll calls recorded this term yet.</p>
          ) : (
            <div className="space-y-5">
              {d.byClass.map(c => (
                <div key={c.className}>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1.5">
                    <span>{c.className}</span>
                    <span className="text-slate-900">{c.pct === null ? "—" : `${c.pct}%`}</span>
                  </div>
                  <div className="w-full bg-slate-200/50 rounded-full h-2.5 overflow-hidden border border-slate-200/50">
                    <div className={`${barColor(c.pct)} h-full rounded-full`} style={{ width: `${c.pct ?? 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <ExceptionsList exceptions={d.exceptions} termName={d.termName} />
      </div>
    </div>
  );
}
