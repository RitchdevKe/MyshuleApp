import Link from "next/link";
import { Calendar, ClipboardEdit, GraduationCap, Trophy, LayoutList, Plus, AlertTriangle } from "lucide-react";
import { getAssessmentOverview } from "@/app/actions/assessment";

const LEVEL_BAR: Record<number, string> = { 4: "bg-emerald-500", 3: "bg-blue-500", 2: "bg-amber-500", 1: "bg-rose-500" };
const LEVEL_SHORT: Record<number, string> = { 4: "EE", 3: "ME", 2: "AE", 1: "BE" };

function daysBetween(from: string, to: string) {
  return Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86400000);
}

export default async function AssessmentOverviewPage() {
  const o = await getAssessmentOverview();
  const totalCbc = o.distribution.reduce((n, d) => n + d.count, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3">
        <Link href="/dashboard/academics/assessment/continuous" className="flex items-center gap-2 px-4 py-2.5 bg-primary-900 text-white rounded-xl text-sm font-black shadow-md hover:bg-primary-800"><Plus className="w-4 h-4" /> Exams, CATs &amp; Marks</Link>
        <Link href="/dashboard/academics/assessment/cbc" className="flex items-center gap-2 px-4 py-2.5 bg-white text-slate-700 border border-slate-200 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-50"><GraduationCap className="w-4 h-4 text-emerald-600" /> Record CBC Assessment</Link>
        <Link href="/dashboard/reports/academic/performance" className="flex items-center gap-2 px-4 py-2.5 bg-white text-slate-700 border border-slate-200 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-50"><Trophy className="w-4 h-4 text-indigo-500" /> Performance Reports</Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm p-6">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2"><Calendar className="w-4 h-4 text-slate-400" /> Upcoming &amp; Running</h3>
          {o.upcoming.length === 0 ? (
            <p className="text-sm font-medium text-slate-500">Nothing scheduled. <Link href="/dashboard/academics/assessment/continuous" className="underline text-primary-700">Create an assessment</Link>.</p>
          ) : (
            <ul className="space-y-3">
              {o.upcoming.map((e) => {
                const d = daysBetween(o.today, e.startDate);
                return (
                  <li key={e.id} className="flex items-center justify-between p-3 rounded-2xl border border-rose-100 bg-rose-50/60">
                    <div>
                      <p className="text-[11px] font-black text-rose-600 uppercase tracking-wider">{e.category}</p>
                      <p className="font-black text-slate-800">{e.name}</p>
                      <p className="text-xs font-bold text-slate-500">{e.context || "All classes"}</p>
                    </div>
                    <span className="text-xs font-black text-slate-600 text-right whitespace-nowrap">{d > 0 ? `In ${d} day${d === 1 ? "" : "s"}` : "In progress"}<span className="block text-[11px] text-slate-400">{e.startDate}</span></span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm p-6">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-500" /> Results Not Yet Published</h3>
          {o.pending.length === 0 ? (
            <p className="text-sm font-medium text-slate-500">All finished assessments are published.</p>
          ) : (
            <ul className="space-y-3">
              {o.pending.map((e) => (
                <li key={e.id} className="flex items-center justify-between p-3 rounded-2xl border border-amber-100 bg-amber-50/60">
                  <div>
                    <p className="font-black text-slate-800">{e.name}</p>
                    <p className="text-xs font-bold text-slate-500">{e.category} · ended {e.endDate} · {e.results} mark(s) entered</p>
                  </div>
                  <Link href="/dashboard/academics/assessment/continuous" className="flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-primary-700"><ClipboardEdit className="w-3.5 h-3.5" /> {e.status}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm p-6">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-1">CBC Levels {o.termName ? `· ${o.termName}` : ""}</h3>
          <p className="text-xs font-bold text-slate-400 mb-4">{totalCbc} assessment record(s)</p>
          {totalCbc === 0 ? <p className="text-sm font-medium text-slate-500">No CBC assessments recorded this term.</p> : (
            <div className="space-y-3">
              {o.distribution.map((d) => (
                <div key={d.level}>
                  <div className="flex justify-between text-xs font-bold text-slate-600 mb-1"><span>{d.label}</span><span>{d.count} ({Math.round((d.count / totalCbc) * 100)}%)</span></div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full rounded-full ${LEVEL_BAR[d.level]}`} style={{ width: `${(d.count / totalCbc) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-5 flex gap-4 text-xs font-bold text-slate-500">
            <Link href="/dashboard/academics/assessment/competencies" className="flex items-center gap-1 hover:text-primary-700"><Trophy className="w-3.5 h-3.5" /> {o.competencies} active competencies</Link>
            <Link href="/dashboard/academics/assessment/rubrics" className="flex items-center gap-1 hover:text-primary-700"><LayoutList className="w-3.5 h-3.5" /> {o.rubrics} active rubrics</Link>
          </div>
        </section>

        <section className="bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm p-6">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4">Recent CBC Records</h3>
          {o.recent.length === 0 ? <p className="text-sm font-medium text-slate-500">None yet.</p> : (
            <ul className="divide-y divide-slate-100">
              {o.recent.map((r) => (
                <li key={r.id} className="py-2.5 flex items-center justify-between">
                  <div><p className="text-sm font-bold text-slate-800">{r.student}</p><p className="text-xs font-bold text-slate-500">{r.subject} · {r.strand} · {r.assessedOn}</p></div>
                  <span className={`text-[11px] font-black text-white px-2 py-0.5 rounded-md ${LEVEL_BAR[r.level]}`}>{LEVEL_SHORT[r.level]}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
