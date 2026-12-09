"use client";

import React from "react";
import Link from "next/link";
import { HeartHandshake, AlertTriangle, CheckCircle2, FileWarning, Plus, Stethoscope, ArrowRight } from "lucide-react";
import type { getDisciplineOverview } from "@/app/actions/student-life/discipline";
import { SESSION_STATUSES, INTERVENTION_STATUSES, SEVERITIES, labelOf } from "../constants";
import { fmtDate, fmtDateTime } from "../ui";

type Overview = Awaited<ReturnType<typeof getDisciplineOverview>>;
const BASE = "/dashboard/student-life/discipline-welfare";

export default function OverviewClient({ data }: { data: Overview }) {
  const { kpis, recentCases, upcomingSessions, interventions } = data;
  const cards = [
    { label: "Open Cases", value: kpis.open, icon: FileWarning, cls: "from-indigo-500/10 to-indigo-600/5 border-indigo-200/60 text-indigo-700" },
    { label: "New This Week", value: kpis.newThisWeek, icon: AlertTriangle, cls: "from-slate-100/60 to-white border-slate-200 text-slate-800" },
    { label: "Resolved", value: kpis.resolved, icon: CheckCircle2, cls: "from-emerald-500/10 to-emerald-600/5 border-emerald-200/60 text-emerald-700" },
    { label: "Serious Open", value: kpis.seriousOpen, icon: AlertTriangle, cls: "from-rose-500/10 to-rose-600/5 border-rose-200/60 text-rose-700" },
  ];

  return (
    <div className="p-8 space-y-8 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px]">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        {cards.map((c) => (
          <div key={c.label} className={`p-6 bg-gradient-to-br border rounded-3xl shadow-sm ${c.cls}`}>
            <c.icon className="w-5 h-5 mb-4 opacity-80" />
            <div className="text-4xl font-black" data-kpi={c.label}>{c.value}</div>
            <div className="text-sm font-bold uppercase tracking-wider mt-1 opacity-70">{c.label}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-white/60 border border-white rounded-3xl p-6 shadow-sm">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">Recent Discipline Cases</h3>
            <Link href={`${BASE}/cases?new=1`} className="flex items-center gap-1 text-xs font-bold bg-indigo-600 text-white px-3 py-1.5 rounded-lg hover:bg-indigo-700">
              <Plus className="w-4 h-4" /> Log Incident
            </Link>
          </div>
          <div className="space-y-3">
            {recentCases.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">No discipline cases recorded yet.</p>
            ) : (
              recentCases.map((inc) => (
                <Link key={inc.id} href={`${BASE}/cases`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white/80 border border-slate-100 rounded-2xl hover:border-indigo-200">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1 text-[10px] font-black text-slate-400">
                      {inc.ref} · {fmtDate(inc.incidentDate)}
                      <span className={`w-2 h-2 rounded-full ${inc.severity === "SEVERE" ? "bg-rose-500" : inc.severity === "MODERATE" ? "bg-amber-500" : "bg-slate-400"}`} title={labelOf(SEVERITIES, inc.severity)}></span>
                    </div>
                    <div className="text-sm font-bold text-slate-700">{inc.student?.name} <span className="text-xs font-medium text-slate-400">{inc.student?.className}</span></div>
                    <div className="text-xs text-slate-500 truncate max-w-[380px]">{inc.description}</div>
                  </div>
                  <span className={`px-3 py-1.5 text-[10px] font-black uppercase tracking-wider border rounded-lg ${inc.status === "RESOLVED" ? "bg-emerald-50 text-emerald-600 border-emerald-200" : "bg-rose-50 text-rose-600 border-rose-200"}`}>
                    {inc.status === "RESOLVED" ? "Closed" : "Open"}
                  </span>
                </Link>
              ))
            )}
          </div>
          {recentCases.length > 0 && (
            <Link href={`${BASE}/cases`} className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800">
              All cases <ArrowRight className="w-3 h-3" />
            </Link>
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-gradient-to-br from-teal-50/80 to-white border border-teal-100 rounded-3xl p-6 shadow-sm">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-sm font-black text-teal-900 uppercase tracking-wider flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-teal-600" /> Upcoming Counselling
              </h3>
              <Link href={`${BASE}/counselling`} className="text-xs font-bold text-teal-700 hover:text-teal-900">Open</Link>
            </div>
            {upcomingSessions.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">No scheduled or ongoing sessions.</p>
            ) : (
              <div className="space-y-2">
                {upcomingSessions.map((s) => (
                  <div key={s.id} className="p-3 bg-white border border-teal-100/60 rounded-2xl">
                    <div className="flex justify-between gap-2">
                      <span className="text-sm font-bold text-slate-800 truncate">{s.student?.name}</span>
                      <span className="text-[10px] font-black uppercase text-teal-700">{labelOf(SESSION_STATUSES, s.status)}</span>
                    </div>
                    <div className="text-xs text-slate-500">{fmtDateTime(s.sessionDate)} · {s.category} · {s.counselor}</div>
                  </div>
                ))}
                <p className="text-[10px] text-slate-400 pt-1">Session notes are confidential and only shown on the Counselling tab.</p>
              </div>
            )}
          </div>

          <div className="bg-gradient-to-br from-indigo-50/80 to-purple-50/50 border border-indigo-100/80 rounded-3xl p-6 shadow-sm">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-sm font-black text-indigo-900 uppercase tracking-wider flex items-center gap-2">
                <HeartHandshake className="w-4 h-4 text-indigo-600" /> Active Interventions
              </h3>
              <Link href={`${BASE}/interventions`} className="text-xs font-bold text-indigo-700 hover:text-indigo-900">Open</Link>
            </div>
            {interventions.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">No active support plans.</p>
            ) : (
              <div className="space-y-2">
                {interventions.map((i) => (
                  <div key={i.id} className="p-3 bg-white border border-indigo-100/60 rounded-2xl">
                    <div className="flex justify-between gap-2">
                      <span className="text-sm font-bold text-slate-800 truncate">{i.student?.name}</span>
                      <span className="text-[10px] font-black uppercase text-indigo-700">{labelOf(INTERVENTION_STATUSES, i.status)} · {i.progress}%</span>
                    </div>
                    <div className="text-xs text-slate-500 truncate">{i.issue} · review {fmtDate(i.nextReview)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
