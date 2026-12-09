import React from "react";
import { getActor } from "@/lib/ownership";
import { incomeStatement, resolvePeriod, yearOptions } from "../_lib/reports";
import ReportToolbar from "../_lib/ReportToolbar";
import { Kpi, Section, money } from "../_lib/ui";

export const dynamic = "force-dynamic";

export default async function IncomeStatementPage({ searchParams }: { searchParams: Promise<{ yearId?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const { tenantId } = await getActor();
  const years = await yearOptions(tenantId);
  const period = resolvePeriod(years, sp);
  const d = await incomeStatement(tenantId, period);
  const csv: (string | number)[][] = [
    ["Section", "Code", "Account", "Amount"],
    ...d.income.map((r) => ["Income", r.code, r.name, r.amount]),
    ["Income", "", "Total income", d.totalIncome],
    ...d.expenses.map((r) => ["Expenses", r.code, r.name, r.amount]),
    ["Expenses", "", "Total expenses", d.totalExpenses],
    ["", "", "Surplus / (deficit)", d.surplus],
  ];
  return (
    <div className="space-y-8">
      <ReportToolbar title="Income Statement" subtitle={`Income and expenditure from posted journals, ${period.label}.`} years={years} period={period} csv={csv} csvName="income-statement" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Kpi label="Total Income" value={money(d.totalIncome)} tone="emerald" />
        <Kpi label="Total Expenses" value={money(d.totalExpenses)} tone="rose" />
        <Kpi label="Surplus / (Deficit)" value={money(d.surplus)} tone="primary" note={d.totalIncome ? `Margin ${((d.surplus / d.totalIncome) * 100).toFixed(1)}%` : undefined} />
      </div>
      <div className="rounded-3xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead><tr className="bg-slate-50 border-b border-slate-200"><th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase">Account</th><th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase text-right">Amount (KSh)</th></tr></thead>
          <tbody>
            <Section title="Income" rows={d.income} total={d.totalIncome} totalLabel="Total income" empty="No income posted in this period" />
            <Section title="Expenses" rows={d.expenses} total={d.totalExpenses} totalLabel="Total expenses" empty="No expenses posted in this period" />
            <tr className="bg-primary-900 text-white print:bg-white print:text-black"><td className="px-6 py-4 font-black text-lg">Surplus / (Deficit)</td><td className="px-6 py-4 text-right font-black text-lg">{money(d.surplus)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Fee discounts and waivers are a contra-income account, so they show as a negative income line.</p>
    </div>
  );
}
