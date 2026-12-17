"use client";

import React, { useState, useTransition } from "react";
import { deleteReport, runReport } from "./actions";
import type { ReportTable } from "../_lib/run";
import { useRouter } from "next/navigation";
import { FileText, Play, Trash2, Plus, Clock, Pencil } from "lucide-react";

type CustomReport = {
  id: string;
  name: string;
  description: string | null;
  type: string;
  config: any;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string | null;
};

export default function MyReportsClient({ reports: initialReports }: { reports: CustomReport[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reports, setReports] = useState(initialReports);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<{ name: string; tables: ReportTable[]; generatedAt: string } | null>(null);

  const handleDelete = (id: string) => {
    if (confirm("Are you sure you want to delete this report?")) {
      startTransition(async () => {
        const r = await deleteReport(id);
        if (r.success) {
          setReports((rs) => rs.filter((x) => x.id !== id));
          if (result && reports.find((x) => x.id === id)?.name === result.name) setResult(null);
          setMessage({ ok: true, text: "Report deleted." });
        } else setMessage({ ok: false, text: r.error || "Could not delete the report." });
      });
    }
  };

  const handleRunReport = async (report: CustomReport) => {
    setRunning(report.id);
    setMessage(null);
    try {
      const r = await runReport(report.id);
      if (r.success) setResult({ name: report.name, tables: r.tables, generatedAt: r.generatedAt });
      else setMessage({ ok: false, text: r.error });
    } catch (e: any) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setRunning(null);
    }
  };

  const downloadCsv = () => {
    if (!result) return;
    const esc = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
    const lines: string[] = [];
    for (const t of result.tables) {
      lines.push(esc(t.title), t.columns.map(esc).join(","), ...t.rows.map((r) => r.map(esc).join(",")), "");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${result.name.replace(/[^a-z0-9]+/gi, "_")}.csv`;
    a.click();
  };

  const navigateToBuilder = () => {
    router.push("/dashboard/reports/custom/builder");
  };

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-12">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white/80 backdrop-blur-xl p-6 md:p-8 rounded-3xl border border-white/60 shadow-sm">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-800 tracking-tight">
            My Reports
          </h1>
          <p className="text-sm md:text-base text-slate-500 font-medium mt-1">
            View, run, and manage your custom reports.
          </p>
        </div>
        <button
          onClick={navigateToBuilder}
          className="bg-primary-900 hover:bg-secondary-500 text-white font-bold py-2.5 px-5 rounded-xl shadow-sm shadow-primary-900/20 transition-colors flex items-center gap-2 text-sm"
        >
          <Plus className="w-4 h-4" /> Open New Report
        </button>
      </div>

      {message && (
        <div role="status" className={`p-4 rounded-2xl text-sm font-medium ${message.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{message.text}</div>
      )}

      {result && (
        <div data-testid="report-result" className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-slate-800">{result.name}</h2>
              <p className="text-xs text-slate-500">Generated {new Date(result.generatedAt).toLocaleString()} for this school only</p>
            </div>
            <div className="flex gap-2">
              <button onClick={downloadCsv} className="px-3 py-2 text-sm font-bold rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100">Download CSV</button>
              <button onClick={() => window.print()} className="px-3 py-2 text-sm font-bold rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200">Print</button>
              <button onClick={() => setResult(null)} className="px-3 py-2 text-sm font-bold rounded-xl text-slate-500 hover:bg-slate-100">Close</button>
            </div>
          </div>
          {result.tables.length === 0 && <p className="text-sm text-slate-500">This report has no valid data sources. Edit it to add one.</p>}
          {result.tables.map((t) => (
            <div key={t.source} className="space-y-2">
              <h3 className="font-bold text-slate-700">{t.title}</h3>
              {t.note && <p className="text-xs text-slate-500">{t.note}</p>}
              {t.rows.length === 0 ? (
                <p className="text-sm text-slate-500">No records for this school yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead><tr>{t.columns.map((c) => <th key={c} className="text-left py-1 pr-4 text-slate-500 font-semibold">{c}</th>)}</tr></thead>
                  <tbody>{t.rows.map((r, i) => <tr key={i} className="border-t border-slate-100">{r.map((v, j) => <td key={j} className="py-1 pr-4 text-slate-700">{typeof v === "number" ? v.toLocaleString() : v}</td>)}</tr>)}</tbody>
                </table>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {reports.length === 0 ? (
          <div className="col-span-full flex flex-col items-center justify-center p-12 bg-white/50 backdrop-blur-xl border border-slate-200/60 rounded-3xl text-center">
            <FileText className="w-12 h-12 text-slate-300 mb-4" />
            <h3 className="text-lg font-bold text-slate-700">No reports found</h3>
            <p className="text-slate-500 mt-1 max-w-sm">
              You haven't created any custom reports yet. Click the button above to get started.
            </p>
          </div>
        ) : (
          reports.map((report) => (
            <div key={report.id} className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-6 shadow-sm flex flex-col h-full hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-4">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-md">
                  {report.type}
                </span>
              </div>
              
              <h3 className="text-lg font-bold text-slate-800 mb-2 line-clamp-1">{report.name}</h3>
              <p className="text-sm text-slate-500 mb-6 flex-grow line-clamp-2">
                {report.description || "No description provided."}
              </p>

              <div className="flex items-center text-xs text-slate-400 font-medium mb-6 gap-2">
                <Clock className="w-3.5 h-3.5" />
                <span>Created {new Date(report.createdAt).toLocaleDateString()}{report.createdBy ? ` by ${report.createdBy}` : ""}</span>
              </div>

              <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                <button
                  onClick={() => handleRunReport(report)}
                  className="flex-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold py-2 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 text-sm"
                >
                  <Play className="w-4 h-4" /> {running === report.id ? "Running..." : "Run"}
                </button>
                <button
                  onClick={() => router.push(`/dashboard/reports/custom/builder?id=${report.id}`)}
                  className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors"
                  title="Edit Report"
                >
                  <Pencil className="w-5 h-5" />
                </button>
                <button
                  onClick={() => handleDelete(report.id)}
                  disabled={isPending}
                  className="p-2 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors disabled:opacity-50"
                  title="Delete Report"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
