import React from "react";
import Link from "next/link";
import { CheckCircle2, Trophy, Users, AlertCircle } from "lucide-react";
import { getStudentLifeSummary } from "@/app/actions/student-life/attendance";

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function StudentLifeDashboard() {
  const s = await getStudentLifeSummary();

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-12">
      <div className="bg-white/40 p-6 md:p-8 rounded-3xl border border-white/60 backdrop-blur-md shadow-sm">
        <h1 className="text-3xl md:text-4xl font-black text-slate-800 tracking-tight">Student Life</h1>
        <p className="text-sm md:text-base text-slate-500 font-medium mt-2 max-w-2xl">
          The student&apos;s experience outside core academics: attendance, welfare, discipline, activities, leadership and engagement.
          {s?.termName ? ` Figures are for ${s.termName} where a term applies.` : ""}
        </p>
      </div>

      {!s ? (
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-600 p-4 rounded-xl font-bold">Failed to load Student Life figures.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Link href="/dashboard/student-life/attendance" className="bg-white/80 border border-slate-200/80 p-6 rounded-3xl shadow-sm hover:shadow-md transition-all group flex flex-col justify-center items-center text-center">
              <div className="text-5xl font-black text-indigo-600 group-hover:scale-105 transition-transform">{s.attendancePct === null ? "—" : `${s.attendancePct}%`}</div>
              <div className="text-sm font-bold text-slate-500 uppercase tracking-widest mt-2">Attendance</div>
              {s.attendancePct === null && <div className="text-xs font-bold text-slate-400 mt-1">No roll calls this term yet</div>}
            </Link>
            <Link href="/dashboard/student-life/discipline-welfare" className="bg-white/80 border border-slate-200/80 p-6 rounded-3xl shadow-sm hover:shadow-md transition-all group flex flex-col justify-center items-center text-center">
              <div className="text-5xl font-black text-rose-600 group-hover:scale-105 transition-transform">{s.openCases}</div>
              <div className="text-sm font-bold text-slate-500 uppercase tracking-widest mt-2">Open Discipline Cases</div>
            </Link>
            <Link href="/dashboard/student-life/activities" className="bg-white/80 border border-slate-200/80 p-6 rounded-3xl shadow-sm hover:shadow-md transition-all group flex flex-col justify-center items-center text-center">
              <div className="text-5xl font-black text-emerald-600 group-hover:scale-105 transition-transform">{s.activities}</div>
              <div className="text-sm font-bold text-slate-500 uppercase tracking-widest mt-2">Clubs &amp; Activities</div>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Link href="/dashboard/student-life/activities" className="bg-white/60 border border-slate-200/60 p-6 rounded-3xl shadow-sm hover:bg-white transition-all flex items-center justify-between">
              <div>
                <div className="text-4xl font-black text-slate-700">{s.members.toLocaleString()}</div>
                <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">Club Memberships</div>
              </div>
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400"><Users className="w-6 h-6" /></div>
            </Link>
            <Link href="/dashboard/student-life/leadership" className="bg-white/60 border border-slate-200/60 p-6 rounded-3xl shadow-sm hover:bg-white transition-all flex items-center justify-between">
              <div>
                <div className="text-4xl font-black text-amber-600">{s.leaders}</div>
                <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">Leadership Posts Filled</div>
              </div>
              <div className="w-12 h-12 rounded-full bg-amber-50 flex items-center justify-center text-amber-500"><Trophy className="w-6 h-6" /></div>
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 bg-rose-50/50 border border-rose-100 rounded-3xl p-6 shadow-sm">
              <h3 className="text-sm font-black text-rose-800 uppercase tracking-wider mb-6 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600" /> Action Required
              </h3>
              <div className="space-y-4">
                {[
                  { label: "Attendance below 80%", value: s.chronic, cls: "bg-rose-100 text-rose-700", href: "/dashboard/student-life/attendance/overview" },
                  { label: "Repeated lateness (3+)", value: s.late, cls: "bg-slate-100 text-slate-700", href: "/dashboard/student-life/attendance/overview" },
                  { label: "Open welfare sessions", value: s.openWelfare, cls: "bg-amber-100 text-amber-700", href: "/dashboard/student-life/discipline-welfare" },
                  { label: "Open discipline cases", value: s.openCases, cls: "bg-indigo-100 text-indigo-700", href: "/dashboard/student-life/discipline-welfare" },
                ].map(r => (
                  <Link key={r.label} href={r.href} className="flex items-center justify-between p-3 bg-white border border-rose-100 rounded-xl shadow-sm hover:shadow-md">
                    <span className="text-sm font-bold text-slate-700">{r.label}</span>
                    <span className={`text-xs font-black px-2 py-1 rounded-md ${r.cls}`}>{r.value}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-slate-200/80 rounded-3xl p-6 shadow-sm">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-6 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-indigo-500" /> Upcoming Events
              </h3>
              {s.events.length === 0 ? (
                <div className="text-sm font-bold text-slate-400">
                  No upcoming events. <Link href="/dashboard/student-life/engagement" className="text-indigo-600 underline">Add one in Engagement</Link>.
                </div>
              ) : (
                <div className="space-y-3">
                  {s.events.map(e => (
                    <div key={e.id} className="flex items-center gap-4 p-3 bg-slate-50 rounded-xl">
                      <div className="w-1.5 h-10 bg-indigo-500 rounded-full" />
                      <div>
                        <div className="font-bold text-slate-800">{e.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{e.location ? `${e.location} • ` : ""}{fmtWhen(e.date)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
