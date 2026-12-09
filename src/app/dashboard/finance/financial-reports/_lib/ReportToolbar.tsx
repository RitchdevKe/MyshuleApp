"use client";

import React, { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Download, Printer } from "lucide-react";

type Year = { id: string; name: string; from: string; to: string; isClosed: boolean };

/** Period picker (financial year or custom dates) plus Print and CSV buttons for a report page. */
export default function ReportToolbar({
  title,
  subtitle,
  years,
  period,
  csv,
  csvName,
  asOfOnly = false,
}: {
  title: string;
  subtitle?: string;
  years: Year[];
  period: { from: string; to: string; yearId: string | null; label: string };
  csv?: (string | number)[][];
  csvName?: string;
  asOfOnly?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [error, setError] = useState("");

  const pickYear = (id: string) => {
    if (id === "custom") return;
    router.push(`${pathname}?yearId=${id}`);
  };
  const apply = () => {
    setError("");
    if (!to || (!asOfOnly && !from)) return setError("Choose the dates first.");
    if (!asOfOnly && from > to) return setError("The start date must be before the end date.");
    router.push(`${pathname}?from=${asOfOnly ? period.from : from}&to=${to}`);
  };
  const downloadCsv = () => {
    if (!csv) return;
    const esc = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = csv.map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${csvName ?? "report"}-${period.from}-to-${period.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="flex flex-col lg:flex-row justify-between lg:items-end gap-4 print:hidden">
        <div>
          <h2 className="text-xl font-black text-slate-800">{title}</h2>
          {subtitle && <p className="text-sm font-medium text-slate-500 mt-1">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-xs font-bold text-slate-500">Financial year</label>
            <select name="yearId" value={period.yearId ?? "custom"} onChange={(e) => pickYear(e.target.value)} className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700">
              {!period.yearId && <option value="custom">Custom dates</option>}
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.isClosed ? " (closed)" : ""}</option>)}
              {years.length === 0 && period.yearId && <option value={period.yearId}>{period.label}</option>}
            </select>
          </div>
          {!asOfOnly && (
            <div>
              <label className="block text-xs font-bold text-slate-500">From</label>
              <input name="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl text-sm" />
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-500">{asOfOnly ? "As at" : "To"}</label>
            <input name="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl text-sm" />
          </div>
          <button onClick={apply} className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50">Apply</button>
          <button onClick={() => window.print()} className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50"><Printer className="w-4 h-4" /> Print</button>
          {csv && <button onClick={downloadCsv} className="flex items-center gap-2 px-4 py-2.5 bg-primary-900 text-white rounded-xl text-sm font-bold hover:bg-primary-800"><Download className="w-4 h-4" /> CSV</button>}
        </div>
      </div>
      {error && <p className="text-sm text-rose-600 font-semibold print:hidden" role="alert">{error}</p>}
      <div className="hidden print:block mb-4">
        <h2 className="text-2xl font-black">{title}</h2>
        <p className="text-sm">{asOfOnly ? `As at ${period.to}` : `${period.label} (${period.from} to ${period.to})`}</p>
      </div>
    </>
  );
}
