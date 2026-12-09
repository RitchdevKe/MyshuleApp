import React from "react";
import Link from "next/link";
import { Info, CalendarX } from "lucide-react";
import { getExcusedAbsences } from "@/app/actions/student-life/attendance";

// Student leave requests have no table yet, so this tab lists the absences that class teachers
// marked as EXCUSED in the morning roll call (with the reason they typed in remarks).

const fmt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export default async function LeaveTab(props: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await props.searchParams;
  const from = typeof sp?.from === "string" ? sp.from : undefined;
  const to = typeof sp?.to === "string" ? sp.to : undefined;
  const res = await getExcusedAbsences(from, to);

  const students = res.success ? new Set(res.rows.map(r => r.studentId)).size : 0;
  const withReason = res.success ? res.rows.filter(r => r.reason).length : 0;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start gap-3 bg-sky-50 border border-sky-200 text-sky-800 rounded-2xl p-4">
        <Info className="w-5 h-5 shrink-0 mt-0.5" />
        <p className="text-sm font-bold">
          Student leave requests (apply, approve, reject) are not available yet. Until they are, record approved leave by marking the
          student <span className="font-black">Excused</span> in the{" "}
          <Link href="/dashboard/student-life/attendance/daily" className="underline">Morning Roll Call</Link> and typing the reason in the remarks.
          Those excused days are listed here.
        </p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="lv-from" className="block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1">From</label>
          <input id="lv-from" name="from" type="date" defaultValue={res.success ? res.from : from}
            className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400" />
        </div>
        <div>
          <label htmlFor="lv-to" className="block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1">To</label>
          <input id="lv-to" name="to" type="date" defaultValue={res.success ? res.to : to}
            className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400" />
        </div>
        <button type="submit" className="px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white text-sm font-bold rounded-xl">Show</button>
      </form>

      {!res.success ? (
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-600 p-4 rounded-xl font-bold">{res.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { label: "Excused days", value: res.rows.length, cls: "text-sky-600" },
              { label: "Students", value: students, cls: "text-indigo-600" },
              { label: "With a reason given", value: withReason, cls: "text-emerald-600" },
            ].map(c => (
              <div key={c.label} className="bg-white/80 border border-slate-100 rounded-2xl p-4 shadow-sm text-center">
                <div className={`text-3xl font-black ${c.cls}`}>{c.value}</div>
                <div className="text-[11px] font-black text-slate-500 uppercase tracking-wider mt-1">{c.label}</div>
              </div>
            ))}
          </div>

          <div className="bg-white/80 border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50">
                <tr>
                  {["Date", "Student", "Class", "Reason (remarks)", "Recorded by", ""].map(h => (
                    <th key={h} className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider border-b border-slate-200 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {res.rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center">
                      <CalendarX className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-bold text-slate-500">No excused absences between {fmt(res.from)} and {fmt(res.to)}.</p>
                    </td>
                  </tr>
                ) : res.rows.map(r => (
                  <tr key={r.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-bold text-slate-700 whitespace-nowrap">{fmt(r.date)}</td>
                    <td className="px-4 py-3">
                      <Link href={`/dashboard/student-life/attendance/students?student=${r.studentId}`} className="font-bold text-slate-800 hover:text-indigo-600">{r.student}</Link>
                      <div className="text-[11px] font-bold text-slate-400">{r.admissionNumber}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.className}</td>
                    <td className="px-4 py-3 text-slate-600">{r.reason || <span className="text-slate-400">No reason recorded</span>}</td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.recordedBy}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link href={`/dashboard/student-life/attendance/daily?streamId=${r.streamId}&date=${r.date}`} className="text-[11px] font-black uppercase tracking-wider text-primary-600 hover:text-secondary-500">Open roll call</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
