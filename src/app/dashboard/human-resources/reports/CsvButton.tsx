"use client";

import React from "react";
import { FileSpreadsheet } from "lucide-react";

type Cell = string | number | null | undefined;

function toCsv(rows: Cell[][]) {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = c === null || c === undefined ? "" : String(c);
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\r\n");
}

/** Downloads the given rows (first row = header) as a CSV file. */
export default function CsvButton({ filename, rows, disabled }: { filename: string; rows: Cell[][]; disabled?: boolean }) {
  const download = () => {
    const blob = new Blob(["﻿" + toCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };
  return (
    <button
      type="button"
      onClick={download}
      disabled={disabled}
      className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200/60 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-xl font-bold text-sm transition-all shadow-sm print:hidden"
    >
      <FileSpreadsheet className="w-4 h-4" />
      Export CSV
    </button>
  );
}
