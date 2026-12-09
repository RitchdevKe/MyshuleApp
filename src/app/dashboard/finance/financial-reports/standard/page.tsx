import React from "react";
import { getActor } from "@/lib/ownership";
import { resolvePeriod, trialBalanceReport, yearOptions } from "../_lib/reports";
import ReportToolbar from "../_lib/ReportToolbar";
import { Kpi, money } from "../_lib/ui";

export const dynamic = "force-dynamic";

/** Trial balance: cumulative balances of every account up to the end date. */
export default async function TrialBalancePage({ searchParams }: { searchParams: Promise<{ yearId?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const { tenantId } = await getActor();
  const years = await yearOptions(tenantId);
  const base = resolvePeriod(years, sp);
  const period = { ...base, label: `As at ${base.to}` };
  const tb = await trialBalanceReport(tenantId, { to: base.to });
  const csv: (string | number)[][] = [["Code", "Account", "Type", "Debit", "Credit"], ...tb.rows.map((r) => [r.accountCode, r.accountName, r.accountType, r.netDebit, r.netCredit]), ["", "Totals", "", tb.totalDebit, tb.totalCredit]];
  return (
    <div className="space-y-8">
      <ReportToolbar title="Trial Balance" subtitle="Every ledger account's balance from posted journals. Debits must equal credits." years={years} period={period} csv={csv} csvName="trial-balance" asOfOnly />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Kpi label="Total Debits" value={money(tb.totalDebit)} />
        <Kpi label="Total Credits" value={money(tb.totalCredit)} />
        <Kpi label="Status" value={tb.balanced ? "Balanced" : "Out of balance"} tone={tb.balanced ? "emerald" : "rose"} note={tb.balanced ? undefined : `Difference ${money(tb.totalDebit - tb.totalCredit)}`} />
      </div>
      <div className="rounded-3xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-primary-900 text-white text-xs uppercase"><tr><th className="px-6 py-3">Code</th><th className="px-6 py-3">Account</th><th className="px-6 py-3">Type</th><th className="px-6 py-3 text-right">Debit</th><th className="px-6 py-3 text-right">Credit</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {tb.rows.length === 0 ? (
              <tr><td colSpan={5} className="px-6 py-10 text-center text-slate-500">Nothing posted up to this date.</td></tr>
            ) : tb.rows.map((r) => (
              <tr key={r.id}><td className="px-6 py-2 text-slate-500">{r.accountCode}</td><td className="px-6 py-2 font-semibold">{r.accountName}</td><td className="px-6 py-2 text-xs">{r.accountType}</td><td className="px-6 py-2 text-right">{r.netDebit ? money(r.netDebit) : ""}</td><td className="px-6 py-2 text-right">{r.netCredit ? money(r.netCredit) : ""}</td></tr>
            ))}
            <tr className="bg-slate-100 font-black"><td colSpan={3} className="px-6 py-3">Totals</td><td className="px-6 py-3 text-right">{money(tb.totalDebit)}</td><td className="px-6 py-3 text-right">{money(tb.totalCredit)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
