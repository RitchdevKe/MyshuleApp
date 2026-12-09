import React from "react";

export const money = (n: number) => (n < 0 ? `(${Math.abs(n).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : n.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export function Section({ title, rows, total, totalLabel, empty }: { title: string; rows: { code?: string; name: string; amount: number }[]; total: number; totalLabel: string; empty: string }) {
  return (
    <>
      <tr className="bg-slate-50/60"><td colSpan={2} className="px-6 py-3 font-black text-slate-800">{title}</td></tr>
      {rows.length === 0 ? (
        <tr><td className="px-8 py-2 text-slate-400 italic">{empty}</td><td className="px-6 py-2 text-right text-slate-400">-</td></tr>
      ) : rows.map((r, i) => (
        <tr key={i} className="border-b border-slate-50">
          <td className="px-8 py-2 text-slate-600">{r.code ? <span className="text-slate-400 mr-2">{r.code}</span> : null}{r.name}</td>
          <td className="px-6 py-2 text-right text-slate-800">{money(r.amount)}</td>
        </tr>
      ))}
      <tr className="border-y border-slate-200"><td className="px-6 py-2 font-black text-slate-800">{totalLabel}</td><td className="px-6 py-2 text-right font-black text-slate-800">{money(total)}</td></tr>
    </>
  );
}

export function Kpi({ label, value, tone = "slate", note }: { label: string; value: string; tone?: "slate" | "emerald" | "rose" | "primary"; note?: string }) {
  const tones = { slate: "bg-white border-slate-200", emerald: "bg-emerald-50 border-emerald-200", rose: "bg-rose-50 border-rose-200", primary: "bg-primary-50 border-primary-200" };
  return (
    <div className={`p-5 rounded-3xl border shadow-sm print:shadow-none ${tones[tone]}`}>
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">{label}</p>
      <p className="text-2xl font-black text-slate-900">{value}</p>
      {note && <p className="text-xs font-semibold text-slate-500 mt-2">{note}</p>}
    </div>
  );
}
