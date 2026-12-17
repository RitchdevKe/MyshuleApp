"use client";
export default function PrintButton() {
  return (
    <button onClick={() => window.print()} className="print:hidden text-xs font-bold px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50">
      Print / Save as PDF
    </button>
  );
}
