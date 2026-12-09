import React from "react";
import { getActor } from "@/lib/ownership";
import { cashFlow, resolvePeriod, yearOptions } from "../_lib/reports";
import ReportToolbar from "../_lib/ReportToolbar";
import { Kpi, Section, money } from "../_lib/ui";

export const dynamic = "force-dynamic";

export default async function CashFlowStatementPage({ searchParams }: { searchParams: Promise<{ yearId?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const { tenantId } = await getActor();
  const years = await yearOptions(tenantId);
  const period = resolvePeriod(years, sp);
  const d = await cashFlow(tenantId, period);
  const csv: (string | number)[][] = [
    ["Section", "Item", "Amount"],
    ["", "Opening cash and bank", d.opening],
    ...d.operating.map((r) => ["Operating", r.name, r.amount]),
    ["Operating", "Net cash from operating activities", d.netOperating],
    ...d.investing.map((r) => ["Investing", r.name, r.amount]),
    ["Investing", "Net cash from investing activities", d.netInvesting],
    ...d.financing.map((r) => ["Financing", r.name, r.amount]),
    ["Financing", "Net cash from financing activities", d.netFinancing],
    ["", "Net change in cash", d.netChange],
    ["", "Closing cash and bank", d.closing],
  ];
  const ok = Math.abs(d.closing - d.ledgerClosing) < 0.01;
  return (
    <div className="space-y-8">
      <ReportToolbar title="Cash Flow Statement" subtitle={`Cash and bank movements from posted journals, ${period.label}.`} years={years} period={period} csv={csv} csvName="cash-flow" />
      {!d.hasCashAccounts ? (
        <p className="text-slate-500 py-10 text-center">No cash or bank ledger accounts yet. They are created when the first receipt posts.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <Kpi label="Opening Cash" value={money(d.opening)} />
            <Kpi label="Net Change" value={money(d.netChange)} tone={d.netChange >= 0 ? "emerald" : "rose"} />
            <Kpi label="Closing Cash" value={money(d.closing)} tone="primary" note={ok ? "Agrees to the cash and bank ledger" : `Ledger shows ${money(d.ledgerClosing)}`} />
            <Kpi label="From Operations" value={money(d.netOperating)} />
          </div>
          <div className="rounded-3xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left text-sm">
              <tbody>
                <tr><td className="px-6 py-3 font-bold">Opening cash and bank</td><td className="px-6 py-3 text-right font-bold">{money(d.opening)}</td></tr>
                <Section title="Operating activities" rows={d.operating} total={d.netOperating} totalLabel="Net cash from operating activities" empty="No operating cash movements" />
                <Section title="Investing activities" rows={d.investing} total={d.netInvesting} totalLabel="Net cash from investing activities" empty="No investing cash movements" />
                <Section title="Financing activities" rows={d.financing} total={d.netFinancing} totalLabel="Net cash from financing activities" empty="No financing cash movements" />
                <tr><td className="px-6 py-3 font-bold">Net change in cash</td><td className="px-6 py-3 text-right font-bold">{money(d.netChange)}</td></tr>
                <tr className="bg-primary-900 text-white print:bg-white print:text-black"><td className="px-6 py-4 font-black text-lg">Closing cash and bank</td><td className="px-6 py-4 text-right font-black text-lg">{money(d.closing)}</td></tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
