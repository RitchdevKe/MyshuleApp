"use client";
import React, { useState } from "react";
import { Download, FileText, FileSpreadsheet, Calendar, BarChart, Loader2, Users, AlertTriangle } from "lucide-react";
import { generateAttendanceReport, type ReportType } from "@/app/actions/student-life/attendance";

type Options = { classes: { id: string; name: string }[]; termName: string; termStart: string; termEnd: string; today: string };
type Report = Extract<Awaited<ReturnType<typeof generateAttendanceReport>>, { success: true }>;

const TYPES: { value: ReportType; label: string }[] = [
  { value: "log", label: "Detailed Attendance Log" },
  { value: "students", label: "Student Summary (lowest first)" },
  { value: "classes", label: "Class Summary" },
];

const csvCell = (v: string | number) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export default function ReportsClient({ options }: { options: Options }) {
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<ReportType>("log");
  const [classId, setClassId] = useState("");
  const [startDate, setStartDate] = useState(options.termStart);
  const [endDate, setEndDate] = useState(options.today);
  const [report, setReport] = useState<(Report & { label: string; range: string }) | null>(null);
  const [error, setError] = useState("");

  const handleGenerate = async () => {
    setError("");
    if (startDate && endDate && startDate > endDate) { setError("The start date must be on or before the end date."); return; }
    setLoading(true);
    try {
      const res = await generateAttendanceReport({ type, classId: classId || undefined, startDate: startDate || undefined, endDate: endDate || undefined });
      if (!res.success) { setError(res.error); setReport(null); return; }
      const cls = options.classes.find(c => c.id === classId)?.name || "Whole school";
      setReport({ ...res, label: TYPES.find(t => t.value === type)!.label, range: `${cls}, ${startDate || "start"} to ${endDate || "today"}` });
    } catch (e) {
      console.error(e);
      setError("Failed to generate the report.");
    } finally {
      setLoading(false);
    }
  };

  const exportCsv = () => {
    if (!report) return;
    const lines = [report.columns, ...report.rows].map(r => r.map(csvCell).join(","));
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${type}-${startDate || "all"}-to-${endDate || "today"}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const pctCol = report ? report.columns.indexOf("Attendance %") : -1;
  const statusCol = report ? report.columns.indexOf("Status") : -1;

  return (
    <div className="p-6 h-full flex flex-col md:flex-row gap-6">
      <div className="w-full md:w-1/3 bg-white/40 backdrop-blur-md rounded-3xl border border-white/60 p-6 shadow-sm flex flex-col gap-6">
        <div>
          <h2 className="text-xl font-black text-slate-800 tracking-tight flex items-center gap-2">
            <BarChart className="w-6 h-6 text-indigo-500" /> Generate Report
          </h2>
          <p className="text-sm font-medium text-slate-500 mt-1">Built from saved morning roll calls. Dates default to {options.termName || "the current term"}.</p>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="rep-type" className="block text-xs font-black uppercase tracking-wider text-slate-600 mb-2">Report Type</label>
            <select id="rep-type" value={type} onChange={e => setType(e.target.value as ReportType)}
              className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:border-indigo-500">
              {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="rep-class" className="block text-xs font-black uppercase tracking-wider text-slate-600 mb-2">Class</label>
            <select id="rep-class" value={classId} onChange={e => setClassId(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:border-indigo-500">
              <option value="">Whole school</option>
              {options.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <span className="block text-xs font-black uppercase tracking-wider text-slate-600 mb-2">Date Range</span>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="date" aria-label="Start date" value={startDate} onChange={e => setStartDate(e.target.value)}
                  className="w-full pl-9 pr-2 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 shadow-sm focus:outline-none focus:border-indigo-500" />
              </div>
              <div className="flex items-center text-slate-400">-</div>
              <div className="relative flex-1">
                <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="date" aria-label="End date" value={endDate} onChange={e => setEndDate(e.target.value)}
                  className="w-full pl-9 pr-2 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 shadow-sm focus:outline-none focus:border-indigo-500" />
              </div>
            </div>
          </div>
          {error && <p role="alert" className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
        </div>

        <div className="mt-auto space-y-3">
          <button onClick={handleGenerate} disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3 bg-indigo-600 text-white font-bold rounded-xl shadow-md shadow-indigo-600/20 hover:bg-indigo-700 transition-colors disabled:opacity-70">
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
            {loading ? "Generating..." : "Generate Report"}
          </button>
          <div className="flex gap-3">
            <button onClick={() => window.print()} disabled={!report}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-white border border-slate-200 text-slate-600 font-bold rounded-xl hover:bg-slate-50 shadow-sm disabled:opacity-50">
              <FileText className="w-4 h-4 text-rose-500" /> Print / PDF
            </button>
            <button onClick={exportCsv} disabled={!report || report.rows.length === 0}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-white border border-slate-200 text-slate-600 font-bold rounded-xl hover:bg-slate-50 shadow-sm disabled:opacity-50">
              <FileSpreadsheet className="w-4 h-4 text-emerald-500" /> CSV
            </button>
          </div>
        </div>
      </div>

      <div className="w-full md:w-2/3 bg-white/60 backdrop-blur-md rounded-3xl border border-white p-6 shadow-sm flex flex-col h-[640px] overflow-hidden">
        {!report && !loading && (
          <div className="flex-1 flex flex-col items-center justify-center text-center">
            <div className="w-20 h-20 bg-slate-100 rounded-3xl flex items-center justify-center mb-4 text-slate-300"><FileText className="w-10 h-10" /></div>
            <h3 className="text-xl font-black text-slate-800">Preview Data</h3>
            <p className="text-sm font-medium text-slate-500 max-w-md mt-2">Pick the report on the left and click &quot;Generate Report&quot; to preview it here before exporting.</p>
          </div>
        )}
        {loading && (
          <div className="flex-1 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-10 h-10 animate-spin text-indigo-500 mb-4" />
            <h3 className="text-xl font-black text-slate-800">Compiling Data...</h3>
          </div>
        )}
        {report && !loading && (
          <div className="flex flex-col h-full">
            <h3 className="text-xl font-black text-slate-800 flex items-center gap-2"><BarChart className="w-6 h-6 text-indigo-500" /> {report.label}</h3>
            <p className="text-xs font-bold text-slate-400 mb-4">{report.range} · {report.summary.records.toLocaleString()} roll call marks{report.truncated ? " (first 20,000 only)" : ""}</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              {[
                { icon: Users, cls: "text-slate-500", label: "Students", value: report.summary.totalStudents },
                { icon: BarChart, cls: "text-emerald-500", label: "Avg Att.", value: report.summary.averageAttendance },
                { icon: AlertTriangle, cls: "text-rose-500", label: "Absences", value: report.summary.totalAbsences },
                { icon: AlertTriangle, cls: "text-amber-500", label: "Below 80%", value: report.summary.chronicAbsentees },
              ].map(c => (
                <div key={c.label} className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm">
                  <div className={`flex items-center gap-2 mb-1 ${c.cls}`}><c.icon className="w-4 h-4" /><span className="text-xs font-bold uppercase">{c.label}</span></div>
                  <div className="text-2xl font-black text-slate-800">{c.value}</div>
                </div>
              ))}
            </div>
            <div className="flex-1 overflow-auto bg-white rounded-2xl border border-slate-100 shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 sticky top-0 z-10">
                  <tr>{report.columns.map(c => <th key={c} className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider border-b border-slate-200 whitespace-nowrap">{c}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.rows.slice(0, 500).map((row, i) => (
                    <tr key={i} className="hover:bg-slate-50/50">
                      {row.map((v, j) => (
                        <td key={j} className="px-4 py-2.5 text-sm text-slate-700 whitespace-nowrap">
                          {j === statusCol ? (
                            <span className={`px-2 py-1 rounded-md text-xs font-bold ${v === "PRESENT" ? "bg-emerald-100 text-emerald-700" : v === "ABSENT" ? "bg-rose-100 text-rose-700" : v === "LATE" ? "bg-amber-100 text-amber-700" : "bg-sky-100 text-sky-700"}`}>{v}</span>
                          ) : j === pctCol ? `${v}%` : (v === "" ? "-" : v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {report.rows.length === 0 && (
                    <tr><td colSpan={report.columns.length} className="px-4 py-8 text-center text-slate-500 text-sm font-medium">No roll call records for the selected class and dates.</td></tr>
                  )}
                </tbody>
              </table>
              {report.rows.length > 500 && <p className="text-xs font-bold text-slate-400 text-center py-2">Showing 500 of {report.rows.length.toLocaleString()} rows. Export CSV for all.</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
