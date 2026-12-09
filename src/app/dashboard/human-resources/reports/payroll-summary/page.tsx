import React from "react";
import Link from "next/link";
import { Coins, TrendingDown, Wallet, Users, CheckCircle2, AlertTriangle } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { deptLabel } from "../_shared";
import CsvButton from "../CsvButton";
import PrintButton from "../PrintButton";

export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;
const kes = (n: number) => `KES ${n.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type Breakdown = { paye?: number; nssf?: number; sha?: number; housingLevy?: number; other?: number; employerNssf?: number; employerHousingLevy?: number };
type Totals = { gross: number; basic: number; allowances: number; paye: number; nssf: number; sha: number; housingLevy: number; other: number; deductions: number; net: number; employer: number; staff: Set<string> };
const empty = (): Totals => ({ gross: 0, basic: 0, allowances: 0, paye: 0, nssf: 0, sha: 0, housingLevy: 0, other: 0, deductions: 0, net: 0, employer: 0, staff: new Set() });

/**
 * Payroll summary from real PayrollRun / Payslip data. Only Approved and Paid runs count (Draft and Cancelled are excluded).
 * Each run is checked against its PAYROLL_RUN journal (Salaries & Wages debit, net of reversals) so HR and Finance agree.
 */
export default async function PayrollSummaryPage({ searchParams }: { searchParams: Promise<{ run?: string; year?: string }> }) {
  const tenantId = await requireTenantId();
  const sp = await searchParams;

  const allRuns = await prisma.payrollRun.findMany({
    where: { tenantId, status: { in: ["Approved", "Paid"] } },
    orderBy: { date: "desc" },
    select: { id: true, period: true, date: true, status: true },
  });
  const years = Array.from(new Set(allRuns.map((r) => r.date.getFullYear()))).sort((a, b) => b - a);
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : null;
  const runs = allRuns.filter((r) => (!sp.run || r.id === sp.run) && (!year || r.date.getFullYear() === year));
  const runIds = runs.map((r) => r.id);

  const [payslips, journalLines] = runIds.length
    ? await Promise.all([
        prisma.payslip.findMany({
          where: { tenantId, payrollRunId: { in: runIds } },
          select: { payrollRunId: true, staffId: true, basicPay: true, allowances: true, deductions: true, netPay: true, breakdown: true, staff: { select: { department: true } } },
        }),
        prisma.journalLine.findMany({
          where: {
            journalEntry: { tenantId, sourceType: "PAYROLL_RUN", sourceId: { in: runIds }, status: "POSTED" },
            account: { systemKey: "SALARIES_EXPENSE" },
          },
          select: { debit: true, credit: true, journalEntry: { select: { sourceId: true } } },
        }),
      ])
    : [[], []];

  const journalGross = new Map<string, number>();
  for (const l of journalLines) {
    const id = l.journalEntry.sourceId!;
    journalGross.set(id, (journalGross.get(id) ?? 0) + l.debit - l.credit);
  }

  const perRun = new Map<string, Totals>();
  const perDept = new Map<string, Totals>();
  const grand = empty();
  for (const p of payslips) {
    const b = (p.breakdown ?? {}) as Breakdown;
    const known = (b.paye ?? 0) + (b.nssf ?? 0) + (b.sha ?? 0) + (b.housingLevy ?? 0);
    const add = (t: Totals) => {
      t.basic += p.basicPay;
      t.allowances += p.allowances;
      t.gross += p.basicPay + p.allowances;
      t.paye += b.paye ?? 0;
      t.nssf += b.nssf ?? 0;
      t.sha += b.sha ?? 0;
      t.housingLevy += b.housingLevy ?? 0;
      t.other += p.breakdown ? b.other ?? Math.max(0, p.deductions - known) : p.deductions;
      t.deductions += p.deductions;
      t.net += p.netPay;
      t.employer += (b.employerNssf ?? 0) + (b.employerHousingLevy ?? 0);
      t.staff.add(p.staffId);
    };
    if (!perRun.has(p.payrollRunId)) perRun.set(p.payrollRunId, empty());
    add(perRun.get(p.payrollRunId)!);
    const d = deptLabel(p.staff.department);
    if (!perDept.has(d)) perDept.set(d, empty());
    add(perDept.get(d)!);
    add(grand);
  }

  const runRows = runs.map((r) => {
    const t = perRun.get(r.id) ?? empty();
    const jg = journalGross.has(r.id) ? r2(journalGross.get(r.id)!) : null;
    return { ...r, t, journal: jg, matches: jg !== null && Math.abs(jg - r2(t.gross)) < 0.01 };
  });
  const deptRows = Array.from(perDept.entries())
    .map(([name, t]) => ({ name, t, percent: grand.gross ? (t.gross / grand.gross) * 100 : 0 }))
    .sort((a, b) => b.t.gross - a.t.gross);
  const mismatches = runRows.filter((r) => !r.matches).length;
  const avgGross = payslips.length ? grand.gross / payslips.length : 0;

  const csv = [
    ["Period", "Pay date", "Status", "Staff", "Gross", "PAYE", "NSSF", "SHA", "Housing levy", "Other deductions", "Total deductions", "Net pay", "Employer statutory", "Journal gross (Salaries & Wages)", "Journal check"],
    ...runRows.map((r) => [
      r.period,
      r.date.toISOString().slice(0, 10),
      r.status,
      r.t.staff.size,
      r2(r.t.gross),
      r2(r.t.paye),
      r2(r.t.nssf),
      r2(r.t.sha),
      r2(r.t.housingLevy),
      r2(r.t.other),
      r2(r.t.deductions),
      r2(r.t.net),
      r2(r.t.employer),
      r.journal ?? "",
      r.matches ? "OK" : r.journal === null ? "No journal" : "Mismatch",
    ]),
    ["Total", "", "", grand.staff.size, r2(grand.gross), r2(grand.paye), r2(grand.nssf), r2(grand.sha), r2(grand.housingLevy), r2(grand.other), r2(grand.deductions), r2(grand.net), r2(grand.employer), "", ""],
    [],
    ["Department", "Staff", "Gross", "Deductions", "Net pay", "% of gross"],
    ...deptRows.map((d) => [d.name, d.t.staff.size, r2(d.t.gross), r2(d.t.deductions), r2(d.t.net), r2(d.percent)]),
  ];

  const selectCls = "px-3 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm";

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-3 mb-2">
        <h2 className="text-lg font-black text-slate-800">Payroll & Compensation Summary</h2>
        <div className="flex flex-wrap gap-2 print:hidden">
          <form method="get" className="flex gap-2">
            <select name="year" defaultValue={year ?? ""} className={selectCls} aria-label="Year">
              <option value="">All years</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select name="run" defaultValue={sp.run ?? ""} className={selectCls} aria-label="Payroll run">
              <option value="">All approved / paid runs</option>
              {allRuns.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.period} ({r.status})
                </option>
              ))}
            </select>
            <button type="submit" className="px-4 py-2 bg-white border border-slate-200/60 hover:bg-slate-50 rounded-xl text-sm font-bold text-slate-700 shadow-sm">
              Apply
            </button>
          </form>
          <CsvButton filename={`payroll-summary${year ? `-${year}` : ""}.csv`} rows={csv} disabled={!runRows.length} />
          <PrintButton />
        </div>
      </div>
      <p className="text-xs text-slate-500">Approved and Paid runs only. Draft and Cancelled runs are excluded. Amounts in KES.</p>

      {runRows.length === 0 ? (
        <div className="bg-white/80 border border-dashed border-slate-300 rounded-3xl p-10 text-center text-slate-500 font-medium">
          {allRuns.length === 0 ? (
            <>
              No approved payroll runs yet. Approve a run in{" "}
              <Link href="/dashboard/human-resources/payroll/runs" className="text-primary-700 underline">
                Payroll &gt; Runs
              </Link>{" "}
              to see the summary.
            </>
          ) : (
            "No approved or paid runs match this filter."
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <Kpi icon={<Coins className="w-5 h-5" />} tone="bg-primary-100 text-primary-600" label="Gross Pay" value={kes(grand.gross)} note={`Basic ${kes(grand.basic)} + allowances ${kes(grand.allowances)}`} />
            <Kpi icon={<TrendingDown className="w-5 h-5" />} tone="bg-rose-100 text-rose-600" label="Total Deductions" value={kes(grand.deductions)} note={`PAYE ${kes(grand.paye)}`} />
            <Kpi icon={<Wallet className="w-5 h-5" />} tone="bg-emerald-100 text-emerald-600" label="Net Pay" value={kes(grand.net)} note={`Employer statutory ${kes(grand.employer)}`} />
            <Kpi icon={<Users className="w-5 h-5" />} tone="bg-amber-100 text-amber-600" label="Staff Paid" value={String(grand.staff.size)} note={`Avg gross per payslip ${kes(avgGross)}`} />
          </div>

          <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold ${mismatches ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`} data-report="journal-check">
            {mismatches ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            {mismatches ? `${mismatches} run(s) do not match their PAYROLL_RUN journal. Check Finance > General Ledger.` : "All runs match their PAYROLL_RUN journals (Salaries & Wages)."}
          </div>

          <Section title="By Payroll Run">
            <table className="w-full text-left border-collapse text-sm" data-report="payroll-runs">
              <thead>
                <tr className="border-b border-slate-200/60 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Staff</th>
                  <th className="py-3 px-3 text-right">Gross</th>
                  <th className="py-3 px-3 text-right">PAYE</th>
                  <th className="py-3 px-3 text-right">NSSF</th>
                  <th className="py-3 px-3 text-right">SHA</th>
                  <th className="py-3 px-3 text-right">Housing</th>
                  <th className="py-3 px-3 text-right">Other</th>
                  <th className="py-3 px-3 text-right">Net</th>
                  <th className="py-3 px-4 text-right">Journal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {runRows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4 font-bold text-slate-800">
                      {r.period}
                      <p className="text-[10px] text-slate-400">{r.date.toLocaleDateString("en-KE")}</p>
                    </td>
                    <td className="py-3 px-3">{r.status}</td>
                    <td className="py-3 px-3 text-right">{r.t.staff.size}</td>
                    <Num v={r.t.gross} bold />
                    <Num v={r.t.paye} />
                    <Num v={r.t.nssf} />
                    <Num v={r.t.sha} />
                    <Num v={r.t.housingLevy} />
                    <Num v={r.t.other} />
                    <Num v={r.t.net} bold />
                    <td className={`py-3 px-4 text-right text-xs font-bold ${r.matches ? "text-emerald-600" : "text-amber-600"}`}>
                      {r.matches ? "OK" : r.journal === null ? "No journal" : `Mismatch (${r.journal.toLocaleString("en-KE")})`}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 font-black">
                  <td className="py-3 px-4" colSpan={2}>
                    Total
                  </td>
                  <td className="py-3 px-3 text-right">{grand.staff.size}</td>
                  <Num v={grand.gross} bold />
                  <Num v={grand.paye} />
                  <Num v={grand.nssf} />
                  <Num v={grand.sha} />
                  <Num v={grand.housingLevy} />
                  <Num v={grand.other} />
                  <Num v={grand.net} bold />
                  <td />
                </tr>
              </tfoot>
            </table>
          </Section>

          <Section title="By Department">
            <table className="w-full text-left border-collapse text-sm" data-report="payroll-departments">
              <thead>
                <tr className="border-b border-slate-200/60 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-3 text-right">Staff</th>
                  <th className="py-3 px-3 text-right">Gross</th>
                  <th className="py-3 px-3 text-right">Deductions</th>
                  <th className="py-3 px-3 text-right">Net</th>
                  <th className="py-3 px-4 w-48">% of gross</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deptRows.map((d) => (
                  <tr key={d.name}>
                    <td className="py-3 px-4 font-bold text-slate-800">{d.name}</td>
                    <td className="py-3 px-3 text-right">{d.t.staff.size}</td>
                    <Num v={d.t.gross} bold />
                    <Num v={d.t.deductions} />
                    <Num v={d.t.net} />
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-primary-500 rounded-full" style={{ width: `${d.percent}%` }} />
                        </div>
                        <span className="text-xs font-bold text-slate-500 w-12 text-right">{d.percent.toFixed(1)}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        </>
      )}
    </div>
  );
}

function Num({ v, bold }: { v: number; bold?: boolean }) {
  return <td className={`py-3 px-3 text-right tabular-nums ${bold ? "font-black text-slate-800" : "text-slate-600"}`}>{v.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white/80 border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden print:shadow-none">
      <div className="p-5 border-b border-slate-200/60 bg-slate-50/50">
        <h3 className="text-lg font-black text-slate-800">{title}</h3>
      </div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

function Kpi({ icon, tone, label, value, note }: { icon: React.ReactNode; tone: string; label: string; value: string; note: string }) {
  return (
    <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm print:shadow-none">
      <div className={`p-2.5 rounded-xl inline-block mb-4 ${tone}`}>{icon}</div>
      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">{label}</p>
      <p className="text-2xl font-black text-slate-800">{value}</p>
      <p className="text-xs font-medium text-slate-500 mt-2">{note}</p>
    </div>
  );
}
