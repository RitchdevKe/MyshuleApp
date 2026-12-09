import React from "react";
import { getActor } from "@/lib/ownership";
import { monthlySummary, resolvePeriod, yearOptions } from "../_lib/reports";
import ReportToolbar from "../_lib/ReportToolbar";
import { Kpi, money } from "../_lib/ui";

export const dynamic = "force-dynamic";

export default async function ManagementReportsPage({ searchParams }: { searchParams: Promise<{ yearId?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const { tenantId } = await getActor();
  const years = await yearOptions(tenantId);
  const period = resolvePeriod(years, sp);
  const rows = await monthlySummary(tenantId, period);
  const t = rows.reduce((a, r) => ({ income: a.income + r.income, expenses: a.expenses + r.expenses, cashIn: a.cashIn + r.cashIn, cashOut: a.cashOut + r.cashOut }), { income: 0, expenses: 0, cashIn: 0, cashOut: 0 });
  const csv: (string | number)[][] = [["Month", "Income", "Expenses", "Surplus", "Cash in", "Cash out"], ...rows.map((r) => [r.month, r.income, r.expenses, r.surplus, r.cashIn, r.cashOut])];
  return (
    <div className="space-y-8">
      <ReportToolbar title="Management Report" subtitle={`Month-by-month income, expenses and cash movement, ${period.label}.`} years={years} period={period} csv={csv} csvName="management-monthly" />
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Kpi label="Income" value={money(t.income)} tone="emerald" />
        <Kpi label="Expenses" value={money(t.expenses)} tone="rose" />
        <Kpi label="Cash received" value={money(t.cashIn)} />
        <Kpi label="Cash paid out" value={money(t.cashOut)} />
      </div>
      <div className="rounded-3xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-primary-900 text-white text-xs uppercase"><tr><th className="px-6 py-3">Month</th><th className="px-6 py-3 text-right">Income</th><th className="px-6 py-3 text-right">Expenses</th><th className="px-6 py-3 text-right">Surplus</th><th className="px-6 py-3 text-right">Cash in</th><th className="px-6 py-3 text-right">Cash out</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? <tr><td colSpan={6} className="px-6 py-10 text-center text-slate-500">Nothing posted in this period.</td></tr> : rows.map((r) => (
              <tr key={r.month}><td className="px-6 py-2 font-semibold">{r.month}</td><td className="px-6 py-2 text-right">{money(r.income)}</td><td className="px-6 py-2 text-right">{money(r.expenses)}</td><td className="px-6 py-2 text-right font-bold">{money(r.surplus)}</td><td className="px-6 py-2 text-right">{money(r.cashIn)}</td><td className="px-6 py-2 text-right">{money(r.cashOut)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
