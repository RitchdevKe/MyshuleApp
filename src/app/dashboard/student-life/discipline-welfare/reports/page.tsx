"use client";

import React, { useEffect, useState } from "react";
import { Download, FileText, Calendar, PieChart, Loader2, Printer } from "lucide-react";
import { getDisciplineReport } from "@/app/actions/student-life/discipline";
import { SEVERITIES, SESSION_STATUSES, INTERVENTION_STATUSES, labelOf } from "../constants";
import { fmtDate } from "../ui";

type Report = Extract<Awaited<ReturnType<typeof getDisciplineReport>>, { success: true }>;
const TYPES = ["Incident Summary", "Student Watchlist", "Intervention Progress", "Counselling Activity"] as const;
type ReportType = (typeof TYPES)[number];

function csvCell(v: unknown) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function download(name: string, rows: (string | number)[][]) {
  const blob = new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function DisciplineReportsPage() {
  const [reportType, setReportType] = useState<ReportType>("Incident Summary");
  const [range, setRange] = useState("all");
  const [report, setReport] = useState<Report | null>(null);
  const [terms, setTerms] = useState<Report["terms"]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      const res = await getDisciplineReport(range);
      if (cancelled) return;
      if (res.success) {
        setReport(res);
        setTerms(res.terms);
      } else setError(res.error);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [range]);

  const handleExport = () => {
    if (!report) return;
    const stamp = new Date().toISOString().slice(0, 10);
    const slug = reportType.toLowerCase().replace(/\s+/g, "-");
    if (reportType === "Incident Summary") {
      download(`discipline-${slug}-${stamp}.csv`, [
        ["Case", "Date", "Student", "Adm No", "Class", "Severity", "Status", "Description", "Action taken", "Reported by", "Added by"],
        ...report.incidents.rows.map((r) => [r.ref, r.incidentDate.slice(0, 10), r.student?.name ?? "", r.student?.admissionNumber ?? "", r.student?.className ?? "", labelOf(SEVERITIES, r.severity), r.status === "RESOLVED" ? "Closed" : "Open", r.description, r.actionTaken, r.reportedBy, r.addedBy]),
      ]);
    } else if (reportType === "Student Watchlist") {
      download(`discipline-${slug}-${stamp}.csv`, [
        ["Student", "Adm No", "Class", "Incidents", "Open", "Severe", "Last incident", "Active intervention"],
        ...report.watchlist.map((w) => [w.student?.name ?? "", w.student?.admissionNumber ?? "", w.student?.className ?? "", w.total, w.open, w.severe, w.last.slice(0, 10), w.hasIntervention ? "Yes" : "No"]),
      ]);
    } else if (reportType === "Intervention Progress") {
      download(`discipline-${slug}-${stamp}.csv`, [
        ["Student", "Class", "Concern", "Goal", "Action", "Staff", "Status", "Progress %", "Next review"],
        ...report.interventions.rows.map((i) => [i.student?.name ?? "", i.student?.className ?? "", i.issue, i.goal, i.action, i.staff, labelOf(INTERVENTION_STATUSES, i.status), i.progress, i.nextReview.slice(0, 10)]),
      ]);
    } else {
      // Counselling export is aggregate only: no student names or notes leave the Counselling tab.
      download(`discipline-${slug}-${stamp}.csv`, [
        ["Group", "Value", "Sessions"],
        ...Object.entries(report.counselling.byCategory).map(([k, v]) => ["Session type", k, v]),
        ...Object.entries(report.counselling.byStatus).map(([k, v]) => ["Status", labelOf(SESSION_STATUSES, k), v]),
      ]);
    }
  };

  const months = report?.incidents.months ?? [];
  const maxMonth = Math.max(1, ...months.map((m) => m.count));

  return (
    <div className="p-8 space-y-8 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px]">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 bg-white/60 p-6 rounded-3xl border border-white/60 shadow-sm print:hidden">
        <div className="space-y-4 flex-1">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-10 h-10 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-800">Reports</h2>
              <p className="text-xs font-bold text-slate-500">Discipline and welfare data for your school</p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1 space-y-1.5">
              <label htmlFor="rtype" className="text-[10px] font-black uppercase tracking-wider text-slate-500 ml-1">Report type</label>
              <select id="rtype" className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700" value={reportType} onChange={(e) => setReportType(e.target.value as ReportType)}>
                {TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="flex-1 space-y-1.5">
              <label htmlFor="rrange" className="text-[10px] font-black uppercase tracking-wider text-slate-500 ml-1">Date range</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <select id="rrange" className="w-full pl-9 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700" value={range} onChange={(e) => setRange(e.target.value)}>
                  <option value="all">All time</option>
                  <option value="30d">Last 30 days</option>
                  <option value="year">This calendar year</option>
                  {terms.map((t) => <option key={t.id} value={`term:${t.id}`}>{t.name}{t.active ? " - current" : ""}</option>)}
                </select>
              </div>
            </div>
          </div>
        </div>
        <div className="flex gap-3">
          <button onClick={() => window.print()} disabled={!report} className="flex items-center gap-2 px-5 py-3 text-sm font-bold text-indigo-700 bg-indigo-50 rounded-xl border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50">
            <Printer className="w-4 h-4" /> Print
          </button>
          <button onClick={handleExport} disabled={!report || loading} className="flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50">
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200/60 rounded-3xl p-8 shadow-sm">
        <div className="flex items-center justify-between mb-8 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-xl font-black text-slate-800">{reportType}</h3>
            <p className="text-sm font-medium text-slate-500 mt-1">{report?.label ?? "..."} • Generated on {fmtDate(new Date().toISOString())}</p>
          </div>
          <div className="w-12 h-12 bg-slate-50 rounded-full flex items-center justify-center border border-slate-100">
            <PieChart className="w-6 h-6 text-slate-400" />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center items-center h-64"><Loader2 className="w-8 h-8 text-indigo-500 animate-spin" /></div>
        ) : error || !report ? (
          <p role="alert" className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">{error || "No data."}</p>
        ) : (
          <div className="space-y-8">
            {reportType === "Incident Summary" && (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { l: "Total incidents", v: report.incidents.total, c: "text-slate-800" },
                    { l: "Open", v: report.incidents.open, c: "text-rose-600" },
                    { l: "Closed", v: report.incidents.resolved, c: "text-emerald-600" },
                    { l: "Severe", v: report.incidents.bySeverity.SEVERE ?? 0, c: "text-rose-700" },
                  ].map((k) => (
                    <div key={k.l} className="bg-slate-50 rounded-2xl border border-slate-100 p-5">
                      <p className="text-sm font-bold text-slate-500 mb-1">{k.l}</p>
                      <p className={`text-3xl font-black ${k.c}`} data-report-kpi={k.l}>{k.v}</p>
                    </div>
                  ))}
                </div>
                <div className="bg-slate-50 rounded-3xl border border-slate-100 p-6">
                  <div className="text-sm font-bold text-slate-500 mb-4">Incidents per month</div>
                  <div className="h-48 flex items-end justify-around gap-3">
                    {months.map((m) => (
                      <div key={m.key} className="flex flex-col items-center justify-end h-full w-12">
                        <span className="text-xs font-bold text-slate-600 mb-1">{m.count}</span>
                        <div className="w-full bg-indigo-500 rounded-t-lg" style={{ height: `${(m.count / maxMonth) * 100}%`, minHeight: m.count ? 4 : 1 }}></div>
                        <span className="text-[10px] font-bold text-slate-400 mt-1">{m.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <Table
                  empty="No incidents in this period."
                  head={["Case", "Date", "Student", "Severity", "Status"]}
                  rows={report.incidents.rows.map((r) => [r.ref, fmtDate(r.incidentDate), `${r.student?.name ?? ""}${r.student?.className ? ` (${r.student.className})` : ""}`, labelOf(SEVERITIES, r.severity), r.status === "RESOLVED" ? "Closed" : "Open"])}
                />
              </>
            )}

            {reportType === "Student Watchlist" && (
              <>
                <p className="text-sm text-slate-500">Students with two or more incidents, or an open severe case, in this period.</p>
                <Table
                  empty="No students meet the watchlist criteria for this period."
                  head={["Student", "Class", "Incidents", "Open", "Severe", "Last incident", "Active plan"]}
                  rows={report.watchlist.map((w) => [w.student?.name ?? "", w.student?.className ?? "", w.total, w.open, w.severe, fmtDate(w.last), w.hasIntervention ? "Yes" : "No"])}
                />
              </>
            )}

            {reportType === "Intervention Progress" && (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  {[
                    { l: "Plans", v: report.interventions.total },
                    ...INTERVENTION_STATUSES.map((s) => ({ l: s.label, v: report.interventions.byStatus[s.value] ?? 0 })),
                    { l: "Avg progress", v: `${report.interventions.avgProgress}%` },
                  ].map((k) => (
                    <div key={k.l} className="bg-slate-50 rounded-2xl border border-slate-100 p-5">
                      <p className="text-sm font-bold text-slate-500 mb-1">{k.l}</p>
                      <p className="text-3xl font-black text-slate-800">{k.v}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-400">Interventions are shown in full regardless of the date range.</p>
                <Table
                  empty="No intervention plans yet."
                  head={["Student", "Concern", "Action", "Status", "Progress", "Next review"]}
                  rows={report.interventions.rows.map((i) => [i.student?.name ?? "", i.issue, i.action, labelOf(INTERVENTION_STATUSES, i.status), `${i.progress}%`, fmtDate(i.nextReview)])}
                />
              </>
            )}

            {reportType === "Counselling Activity" && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-50 rounded-2xl border border-slate-100 p-5">
                    <p className="text-sm font-bold text-slate-500 mb-1">Sessions</p>
                    <p className="text-3xl font-black text-slate-800">{report.counselling.total}</p>
                  </div>
                  <div className="bg-slate-50 rounded-2xl border border-slate-100 p-5">
                    <p className="text-sm font-bold text-slate-500 mb-1">Students seen</p>
                    <p className="text-3xl font-black text-slate-800">{report.counselling.students}</p>
                  </div>
                </div>
                <div className="grid md:grid-cols-2 gap-6">
                  <Table empty="No sessions in this period." head={["Session type", "Sessions"]} rows={Object.entries(report.counselling.byCategory)} />
                  <Table empty="No sessions in this period." head={["Status", "Sessions"]} rows={Object.entries(report.counselling.byStatus).map(([k, v]) => [labelOf(SESSION_STATUSES, k), v])} />
                </div>
                <p className="text-xs text-slate-400">Counts only. Student names and confidential notes are available only on the Counselling tab.</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
          <tr>{head.map((h) => <th key={h} className="px-5 py-3 font-bold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 ? (
            <tr><td colSpan={head.length} className="px-5 py-8 text-center text-slate-500">{empty}</td></tr>
          ) : (
            rows.map((r, i) => (
              <tr key={i} className="hover:bg-slate-50/50">
                {r.map((c, j) => <td key={j} className="px-5 py-3 text-slate-700">{c}</td>)}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
