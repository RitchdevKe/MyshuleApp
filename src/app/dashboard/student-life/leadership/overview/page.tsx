import React from "react";
import Link from "next/link";
import { Award, Vote, Shield, Users, AlertCircle, Plus } from "lucide-react";
import { getLeadershipOverviewData } from "../actions";

export const dynamic = "force-dynamic";

export default async function LeadershipOverviewPage() {
  const data = await getLeadershipOverviewData();
  const executive = data.leaders.filter((l) => l.category === "Executive");
  const shown = executive.length ? executive : data.leaders;
  const f = data.featured;

  const quickStats = [
    { label: "Positions", value: data.totalPositions, icon: Shield, color: "text-blue-500", bg: "bg-blue-50" },
    { label: "Student Leaders", value: data.distinctLeaders, icon: Users, color: "text-green-500", bg: "bg-green-50" },
    { label: "Vacant Posts", value: data.vacant, icon: AlertCircle, color: "text-amber-500", bg: "bg-amber-50" },
    { label: "Elections", value: data.electionCount, icon: Vote, color: "text-purple-500", bg: "bg-purple-50" },
  ];

  return (
    <div className="p-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div className="col-span-1 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Award className="w-5 h-5 text-secondary-500" /> {executive.length || !data.leaders.length ? "Executive Council" : "Current Leaders"}
            </h3>
            <Link href="/dashboard/student-life/leadership/positions" className="px-3 py-1.5 bg-primary-50 text-primary-900 hover:bg-primary-100 rounded-xl transition text-xs font-bold uppercase tracking-wider flex items-center gap-1">
              <Plus className="w-3 h-3" /> Manage Positions
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {shown.map((leader) => (
              <div key={leader.id} className="p-4 bg-white/60 backdrop-blur-md border border-white rounded-2xl shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-primary-50 flex items-center justify-center font-black text-primary-900 text-lg shadow-inner">{leader.name.charAt(0)}</div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-secondary-500 mb-0.5">{leader.role}</div>
                  <div className="font-bold text-slate-800">{leader.name}</div>
                  <div className="text-xs text-slate-500">{leader.className || "No class"}</div>
                </div>
              </div>
            ))}
            {shown.length === 0 && (
              <div className="col-span-1 md:col-span-2 p-8 text-center text-slate-500 bg-white/40 rounded-2xl border border-dashed border-slate-300">
                No student leaders assigned yet. Create positions and assign holders on the Positions tab.
              </div>
            )}
          </div>
        </div>

        <div className="bg-primary-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
          <div className="absolute -top-10 -right-10 p-4 opacity-10"><Vote className="w-48 h-48" /></div>
          <div className="relative z-10 flex flex-col h-full justify-between">
            {f ? (
              <div>
                <h3 className="text-xs font-black text-secondary-400 uppercase tracking-widest mb-6">{f.title}</h3>
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1.5">
                      <span className="text-primary-100">Voting Progress</span>
                      <span className="text-white">{f.turnout}% Turnout</span>
                    </div>
                    <div className="w-full bg-primary-800 rounded-full h-2.5 shadow-inner overflow-hidden">
                      <div className="bg-gradient-to-r from-secondary-500 to-amber-300 h-2.5 rounded-full" style={{ width: `${f.turnout}%` }} />
                    </div>
                  </div>
                  <div className="pt-4 border-t border-primary-800">
                    <div className="text-3xl font-black tracking-tight mb-1">{f.status}</div>
                    <div className="text-xs font-medium text-primary-200">
                      {new Date(f.date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })} · {f.candidates} candidate{f.candidates === 1 ? "" : "s"} · {f.voters} eligible voters
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <h3 className="text-xs font-black text-secondary-400 uppercase tracking-widest mb-6">Elections</h3>
                <p className="text-sm text-primary-100">No elections have been set up yet.</p>
              </div>
            )}
            <Link href="/dashboard/student-life/leadership/elections" className="w-full mt-6 bg-secondary-500 hover:bg-secondary-600 text-white font-bold py-3 px-4 rounded-xl transition-colors shadow-md flex items-center justify-center gap-2">
              <Vote className="w-4 h-4" /> Manage Elections
            </Link>
          </div>
        </div>

        <div className="col-span-1 lg:col-span-3 grid grid-cols-2 md:grid-cols-4 gap-6 mt-2">
          {quickStats.map((stat) => (
            <div key={stat.label} className="bg-white/60 backdrop-blur-md border border-white p-5 rounded-2xl shadow-sm flex items-center gap-4">
              <div className={`w-12 h-12 rounded-xl ${stat.bg} flex items-center justify-center`}><stat.icon className={`w-6 h-6 ${stat.color}`} /></div>
              <div>
                <div className="text-2xl font-black text-slate-800">{stat.value}</div>
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">{stat.label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
