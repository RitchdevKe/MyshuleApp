import React from "react";
import Link from "next/link";
import { getActor } from "@/lib/ownership";
import { cashMovements, periodRange } from "../_lib/cash-movements";

export const dynamic = "force-dynamic";

const fmt = (n: number) => n.toLocaleString("en-KE", { maximumFractionDigits: 2 });
const SOURCE_LABEL: Record<string, string> = { PAYMENT: "Fee receipts", REFUND: "Refunds", BANK_TXN: "Bank transactions", PETTY_CASH: "Petty cash", MANUAL: "Manual journals" };

export default async function CashFlowPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const actor = await getActor();
  const range = periodRange(sp.period, sp.from, sp.to);
  const cf = await cashMovements(actor.tenantId, range.from, range.to);

  const bySource = new Map<string, { inflow: number; outflow: number }>();
  const byMonth = new Map<string, { inflow: number; outflow: number }>();
  for (const m of cf.movements) {
    const k = SOURCE_LABEL[m.sourceType ?? "MANUAL"] ?? m.sourceType ?? "Manual journals";
    const s = bySource.get(k) ?? { inflow: 0, outflow: 0 };
    const mk = `${m.date.getFullYear()}-${String(m.date.getMonth() + 1).padStart(2, "0")}`;
    const mo = byMonth.get(mk) ?? { inflow: 0, outflow: 0 };
    if (m.net > 0) { s.inflow += m.net; mo.inflow += m.net; } else { s.outflow -= m.net; mo.outflow -= m.net; }
    bySource.set(k, s);
    byMonth.set(mk, mo);
  }
  const months = Array.from(byMonth.entries()).sort(([a], [b]) => a.localeCompare(b));
  const maxMonth = Math.max(1, ...months.map(([, v]) => Math.max(v.inflow, v.outflow)));
  const periods = [["month", "This month"], ["quarter", "This quarter"], ["year", "This year"]];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800">Cash Flow</h2>
          <p className="text-sm font-medium text-slate-500 mt-1">{range.label}. From posted journal lines on cash, bank, mobile money and petty cash accounts. Moves between those accounts are left out.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {periods.map(([k, l]) => (
            <Link key={k} href={`?period=${k}`} className={`px-3 py-2 rounded-xl text-sm font-bold ${(sp.period ?? "month") === k ? "bg-primary-900 text-white" : "bg-slate-100 text-slate-700"}`}>{l}</Link>
          ))}
          <form className="flex items-center gap-1">
            <input type="hidden" name="period" value="custom" />
            <input type="date" name="from" defaultValue={sp.from} aria-label="From" className="px-2 py-1.5 border border-slate-200 rounded-lg text-sm" />
            <input type="date" name="to" defaultValue={sp.to} aria-label="To" className="px-2 py-1.5 border border-slate-200 rounded-lg text-sm" />
            <button className="px-3 py-2 rounded-xl text-sm font-bold bg-slate-100">Apply</button>
          </form>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-6 rounded-3xl bg-emerald-50 border border-emerald-100"><p className="text-xs font-bold uppercase text-emerald-700">Cash in</p><p className="text-3xl font-black text-emerald-800" data-cf="in">KSh {fmt(cf.inflow)}</p></div>
        <div className="p-6 rounded-3xl bg-rose-50 border border-rose-100"><p className="text-xs font-bold uppercase text-rose-700">Cash out</p><p className="text-3xl font-black text-rose-800" data-cf="out">KSh {fmt(cf.outflow)}</p></div>
        <div className="p-6 rounded-3xl bg-slate-50 border border-slate-200"><p className="text-xs font-bold uppercase text-slate-500">Net cash flow</p><p className="text-3xl font-black text-slate-800" data-cf="net">KSh {fmt(cf.inflow - cf.outflow)}</p><p className="text-xs text-slate-500 mt-1">{cf.internalCount} internal transfer(s) excluded</p></div>
      </div>

      {cf.movements.length === 0 ? (
        <div className="py-12 text-center text-slate-500 bg-white rounded-3xl border border-slate-200">
          No posted cash movements in this period. Fee receipts appear here once they are posted to the ledger.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-6">
              <h3 className="font-bold text-slate-800 mb-4">By month</h3>
              <div className="space-y-3">
                {months.map(([k, v]) => (
                  <div key={k}>
                    <div className="flex justify-between text-xs font-bold text-slate-500"><span>{k}</span><span>+{fmt(v.inflow)} / -{fmt(v.outflow)}</span></div>
                    <div className="h-2 bg-emerald-500 rounded mt-1" style={{ width: `${(v.inflow / maxMonth) * 100}%` }} />
                    <div className="h-2 bg-rose-400 rounded mt-0.5" style={{ width: `${(v.outflow / maxMonth) * 100}%` }} />
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 p-6">
              <h3 className="font-bold text-slate-800 mb-4">By source</h3>
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-slate-500 uppercase"><th className="text-left pb-2">Source</th><th className="text-right pb-2">In</th><th className="text-right pb-2">Out</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {Array.from(bySource.entries()).map(([k, v]) => <tr key={k}><td className="py-2 font-semibold">{k}</td><td className="py-2 text-right text-emerald-700">{fmt(v.inflow)}</td><td className="py-2 text-right text-rose-700">{fmt(v.outflow)}</td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50"><h3 className="font-bold text-slate-800">Movements</h3></div>
            <table className="w-full text-sm text-left">
              <tbody className="divide-y divide-slate-100">
                {cf.movements.slice(0, 200).map((m) => (
                  <tr key={m.entryId}>
                    <td className="px-4 py-2 whitespace-nowrap">{m.date.toLocaleDateString("en-KE")}</td>
                    <td className="px-4 py-2 text-xs text-slate-500">{m.entryNumber}</td>
                    <td className="px-4 py-2 font-semibold text-slate-800">{m.description}</td>
                    <td className={`px-4 py-2 text-right font-black ${m.net > 0 ? "text-emerald-600" : "text-slate-800"}`}>{m.net > 0 ? "+" : ""}{fmt(m.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
