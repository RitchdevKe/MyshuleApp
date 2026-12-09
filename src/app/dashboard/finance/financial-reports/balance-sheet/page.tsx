import React from "react";
import { getActor } from "@/lib/ownership";
import { balanceSheet, resolvePeriod, yearOptions } from "../_lib/reports";
import ReportToolbar from "../_lib/ReportToolbar";
import { Kpi, Section, money } from "../_lib/ui";

export const dynamic = "force-dynamic";

export default async function BalanceSheetPage({ searchParams }: { searchParams: Promise<{ yearId?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const { tenantId } = await getActor();
  const years = await yearOptions(tenantId);
  const base = resolvePeriod(years, sp);
  const today = new Date().toISOString().slice(0, 10);
  const asOf = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : base.to > today && base.from <= today ? today : base.to;
  const fy = years.find((y) => y.from <= asOf && y.to >= asOf);
  const yearStart = fy?.from ?? `${asOf.slice(0, 4)}-01-01`;
  const period = { from: yearStart, to: asOf, yearId: fy?.id ?? null, label: `As at ${asOf}` };
  const d = await balanceSheet(tenantId, asOf, yearStart);
  const balanced = Math.abs(d.difference) < 0.01;
  const equityRows = [
    ...d.equity,
    { name: "Accumulated surplus (prior years)", amount: d.priorSurplus },
    { name: `Current year surplus (since ${yearStart})`, amount: d.currentSurplus },
  ];
  const csv: (string | number)[][] = [
    ["Section", "Code", "Account", "Amount"],
    ...d.assets.map((r) => ["Assets", r.code, r.name, r.amount]),
    ["Assets", "", "Total assets", d.totalAssets],
    ...d.liabilities.map((r) => ["Liabilities", r.code, r.name, r.amount]),
    ["Liabilities", "", "Total liabilities", d.totalLiabilities],
    ...equityRows.map((r) => ["Equity", "code" in r ? (r as any).code : "", r.name, r.amount]),
    ["Equity", "", "Total equity", d.totalEquity],
    ["", "", "Liabilities + equity", d.totalLiabilities + d.totalEquity],
  ];
  return (
    <div className="space-y-8">
      <ReportToolbar title="Balance Sheet" subtitle="Statement of financial position from posted journals." years={years} period={period} csv={csv} csvName="balance-sheet" asOfOnly />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Kpi label="Total Assets" value={money(d.totalAssets)} />
        <Kpi label="Total Liabilities" value={money(d.totalLiabilities)} />
        <Kpi label="Total Equity" value={money(d.totalEquity)} tone={balanced ? "primary" : "rose"} note={balanced ? "Assets = Liabilities + Equity" : `Out of balance by ${money(d.difference)}`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="rounded-3xl border border-slate-200 overflow-hidden self-start">
          <table className="w-full text-left text-sm"><tbody>
            <Section title="Assets" rows={d.assets} total={d.totalAssets} totalLabel="Total assets" empty="No asset balances" />
          </tbody></table>
        </div>
        <div className="rounded-3xl border border-slate-200 overflow-hidden self-start">
          <table className="w-full text-left text-sm"><tbody>
            <Section title="Liabilities" rows={d.liabilities} total={d.totalLiabilities} totalLabel="Total liabilities" empty="No liability balances" />
            <Section title="Equity" rows={equityRows} total={d.totalEquity} totalLabel="Total equity" empty="" />
            <tr className="bg-primary-50"><td className="px-6 py-3 font-black text-primary-900">Liabilities + Equity</td><td className="px-6 py-3 text-right font-black text-primary-900">{money(d.totalLiabilities + d.totalEquity)}</td></tr>
          </tbody></table>
        </div>
      </div>
      <p className="text-xs text-slate-500">A negative receivable means students have paid more than they were invoiced (or receipts were posted for invoices not yet in the ledger).</p>
    </div>
  );
}
