import React from "react";
import Link from "next/link";
import { Activity, Briefcase, Info, Shield } from "lucide-react";
import { getLeadershipReportData } from "../actions";

export const dynamic = "force-dynamic";

/**
 * Leadership activities.
 * There is no table for student-led initiatives yet (see "Schema requests"), so this page shows
 * real data only: each supervisor and the student leaders they oversee. The previous version kept
 * initiatives in browser memory, which were lost on reload.
 */
export default async function LeadershipActivitiesPage() {
  const data = await getLeadershipReportData();
  const groups = new Map<string, typeof data.roster>();
  data.roster
    .filter((r) => r.holder)
    .forEach((r) => {
      const k = r.supervisor || "No supervisor assigned";
      groups.set(k, [...(groups.get(k) ?? []), r]);
    });
  const entries = Array.from(groups.entries()).sort((a, b) => (a[0] === "No supervisor assigned" ? 1 : b[0] === "No supervisor assigned" ? -1 : a[0].localeCompare(b[0])));

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start gap-3 p-4 rounded-2xl border border-blue-200 bg-blue-50 text-sm text-blue-900">
        <Info className="w-5 h-5 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Initiative tracking is not available yet.</p>
          <p className="mt-1 text-blue-800">
            Student-led initiatives (title, student lead, staff sponsor, date, status) need their own database table before they can be saved.
            Until then, this page shows who supervises each student leader.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
          <Activity className="w-5 h-5 text-secondary-500" /> Leaders by Supervisor
        </h3>
        <Link href="/dashboard/student-life/leadership/positions" className="text-xs font-bold text-primary-700 hover:underline">Assign supervisors on Positions</Link>
      </div>

      {entries.length === 0 ? (
        <div className="py-12 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
          No student leaders assigned yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {entries.map(([supervisor, rows]) => (
            <div key={supervisor} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center"><Briefcase className="w-4 h-4" /></div>
                <div>
                  <div className="font-bold text-slate-800">{supervisor}</div>
                  <div className="text-xs text-slate-500">{rows.length} leader{rows.length === 1 ? "" : "s"}</div>
                </div>
              </div>
              <ul className="space-y-2">
                {rows.map((r) => (
                  <li key={`${r.title}-${r.term}`} className="flex items-center gap-2 text-sm">
                    <Shield className="w-3.5 h-3.5 text-secondary-500 shrink-0" />
                    <span className="font-semibold text-slate-700">{r.title}:</span>
                    <span className="text-slate-600 truncate">{r.holder}{r.className ? ` (${r.className})` : ""}</span>
                    {r.status !== "Active" && <span className="ml-auto text-[10px] font-bold text-red-600">{r.status}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
