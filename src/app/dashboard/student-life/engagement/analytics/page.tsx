import React from "react";
import { Users, Activity } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getParticipationData } from "../_lib/data";
import ExportButton from "./ExportButton";

export default async function EngagementAnalyticsPage() {
  const tenantId = await requireTenantId();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [p, campaigns, activeCampaigns, upcomingEvents, surveyAgg] = await Promise.all([
    getParticipationData(tenantId),
    prisma.engagementCampaign.count({ where: { tenantId } }),
    prisma.engagementCampaign.count({ where: { tenantId, status: "Active" } }),
    prisma.engagementEvent.count({ where: { tenantId, date: { gte: startOfToday } } }),
    prisma.engagementSurvey.aggregate({ where: { tenantId }, _sum: { responses: true }, _count: true }),
  ]);

  const metrics = [
    { label: "Participation rate", value: `${p.participationRate}%`, sub: `${p.participating} of ${p.totalStudents} active students` },
    { label: "Students not in any activity", value: p.inactive.toLocaleString(), sub: "Active students with no membership" },
    { label: "Active campaigns", value: activeCampaigns.toLocaleString(), sub: `${campaigns} total · ${upcomingEvents} upcoming events` },
    { label: "Survey responses", value: (surveyAgg._sum.responses ?? 0).toLocaleString(), sub: `Across ${surveyAgg._count} surveys` },
  ];

  const typeTotal = p.byType.CLUB + p.byType.SPORT + p.byType.SOCIETY;
  const pct = (n: number) => (typeTotal ? Math.round((n / typeTotal) * 100) : 0);
  const activityDist = [
    { label: "Sports", count: p.byType.SPORT, pct: pct(p.byType.SPORT), color: "bg-emerald-500" },
    { label: "Clubs", count: p.byType.CLUB, pct: pct(p.byType.CLUB), color: "bg-indigo-500" },
    { label: "Societies", count: p.byType.SOCIETY, pct: pct(p.byType.SOCIETY), color: "bg-rose-500" },
  ];

  const csvRows: string[][] = [
    ["Metric", "Value"],
    ...metrics.map((m) => [m.label, m.value]),
    [],
    ["Class", "Active students", "In 1+ activity", "Rate %"],
    ...p.classRows.map((c) => [c.name, String(c.total), String(c.active), String(c.pct)]),
    [],
    ["Activity", "Type", "Patron", "Members"],
    ...p.activities.map((a) => [a.name, a.type, a.patron ?? "", String(a.members)]),
  ];

  return (
    <div className="p-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-lg font-black text-slate-800">Engagement Analytics</h2>
          <p className="text-sm text-slate-500 font-medium">Live figures from activity memberships, campaigns, events and surveys.</p>
        </div>
        <ExportButton rows={csvRows} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {metrics.map((m) => (
          <div key={m.label} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{m.label}</div>
            <div className="text-3xl font-black text-slate-800">{m.value}</div>
            <div className="text-xs font-medium text-slate-500 mt-1">{m.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-6"><Activity className="w-5 h-5 text-indigo-500" /> Participation by class</h3>
          {p.classRows.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-slate-500">No active students yet.</div>
          ) : (
            <div className="h-48 flex items-end justify-between gap-2 px-2">
              {p.classRows.map((c) => (
                <div key={c.name} className="w-full flex flex-col justify-end items-center gap-2 h-full">
                  <div className="w-full bg-indigo-100 rounded-t-lg h-full flex items-end" title={`${c.name}: ${c.active}/${c.total} (${c.pct}%)`}>
                    <div className="w-full bg-indigo-500 rounded-t-lg" style={{ height: `${c.pct}%` }} />
                  </div>
                  <div className="text-[10px] font-bold text-slate-500 truncate max-w-full" title={c.name}>{c.name}</div>
                  <div className="text-[10px] font-black text-slate-700">{c.pct}%</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col">
          <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-6"><Users className="w-5 h-5 text-emerald-500" /> Memberships by activity type</h3>
          {typeTotal === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500">No activity memberships recorded yet.</div>
          ) : (
            <div className="flex-1 flex flex-col justify-center gap-4">
              {activityDist.map((d) => (
                <div key={d.label}>
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className="text-slate-600">{d.label}</span>
                    <span className="text-slate-800">{d.count} · {d.pct}%</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2"><div className={`${d.color} h-2 rounded-full`} style={{ width: `${d.pct}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
