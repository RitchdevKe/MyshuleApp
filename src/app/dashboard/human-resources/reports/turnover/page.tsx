import React from "react";
import { UserMinus, Users, Calendar, UserPlus } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { deptLabel, YEAR_MS } from "../_shared";
import CsvButton from "../CsvButton";
import PrintButton from "../PrintButton";

export const dynamic = "force-dynamic";

const LEFT = ["RESIGNED", "TERMINATED"];

/**
 * Turnover from Staff.hireDate / endDate / status. A leaver is a RESIGNED or TERMINATED staff member;
 * the exit date is endDate. Leavers with no exit date are listed separately and left out of the yearly rate.
 */
export default async function TurnoverPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const tenantId = await requireTenantId();
  const sp = await searchParams;
  const now = new Date();
  const thisYear = now.getFullYear();
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : thisYear;

  const staff = await prisma.staff.findMany({
    where: { tenantId },
    select: { id: true, employeeNumber: true, firstName: true, lastName: true, department: true, status: true, hireDate: true, endDate: true },
  });

  const start = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31, 23, 59, 59);
  const end = year === thisYear ? now : yearEnd;
  const left = (s: (typeof staff)[number]) => LEFT.includes(s.status);
  // Leavers without an exit date are reported separately and left out of every count.
  const employedAt = (s: (typeof staff)[number], d: Date) => {
    if (left(s) && !s.endDate) return false;
    return s.hireDate <= d && !(left(s) && s.endDate! <= d);
  };

  const startCount = staff.filter((s) => s.hireDate < start && employedAt(s, start)).length;
  const endCount = staff.filter((s) => employedAt(s, end)).length;
  const leavers = staff.filter((s) => left(s) && s.endDate && s.endDate >= start && s.endDate <= yearEnd).sort((a, b) => b.endDate!.getTime() - a.endDate!.getTime());
  const noExitDate = staff.filter((s) => left(s) && !s.endDate);
  const hires = staff.filter((s) => s.hireDate >= start && s.hireDate <= end).length;
  const avgHeadcount = (startCount + endCount) / 2;
  const turnoverRate = avgHeadcount ? (leavers.length / avgHeadcount) * 100 : 0;
  const stayers = staff.filter((s) => s.hireDate < start && employedAt(s, start) && employedAt(s, end)).length;
  const retentionRate = startCount ? (stayers / startCount) * 100 : 0;
  const tenureYrs = (s: (typeof staff)[number]) => Math.max(0, s.endDate!.getTime() - s.hireDate.getTime()) / YEAR_MS;
  const avgLeaverTenure = leavers.length ? leavers.reduce((t, s) => t + tenureYrs(s), 0) / leavers.length : 0;

  const reasons = [
    { reason: "Resignation", count: leavers.filter((s) => s.status === "RESIGNED").length, color: "bg-rose-500" },
    { reason: "Termination", count: leavers.filter((s) => s.status === "TERMINATED").length, color: "bg-slate-700" },
  ];
  const byDept = Array.from(new Set(leavers.map((s) => deptLabel(s.department))))
    .map((d) => ({ name: d, count: leavers.filter((s) => deptLabel(s.department) === d).length }))
    .sort((a, b) => b.count - a.count);

  const firstYear = Math.min(thisYear, ...staff.map((s) => s.hireDate.getFullYear()));
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, i) => thisYear - i);

  const csv = [
    ["Employee no.", "Name", "Department", "Reason", "Hire date", "Exit date", "Tenure (yrs)"],
    ...leavers.map((s) => [s.employeeNumber, `${s.firstName} ${s.lastName}`, deptLabel(s.department), s.status === "RESIGNED" ? "Resignation" : "Termination", s.hireDate.toISOString().slice(0, 10), s.endDate!.toISOString().slice(0, 10), tenureYrs(s).toFixed(1)]),
    [],
    ["Year", year],
    ["Headcount at start", startCount],
    ["Headcount at end", endCount],
    ["Hires", hires],
    ["Leavers", leavers.length],
    ["Turnover rate %", turnoverRate.toFixed(1)],
    ["Retention rate %", retentionRate.toFixed(1)],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-3 mb-2">
        <h2 className="text-lg font-black text-slate-800">Turnover & Retention, {year}</h2>
        <div className="flex gap-2 print:hidden">
          <form method="get" className="flex gap-2">
            <select name="year" defaultValue={year} aria-label="Year" className="px-3 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button type="submit" className="px-4 py-2 bg-white border border-slate-200/60 hover:bg-slate-50 rounded-xl text-sm font-bold text-slate-700 shadow-sm">
              Apply
            </button>
          </form>
          <CsvButton filename={`turnover-${year}.csv`} rows={csv} disabled={!staff.length} />
          <PrintButton />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6" data-report="turnover-kpis">
        <Kpi icon={<UserMinus className="w-6 h-6" />} tone="bg-rose-50 text-rose-600" label="Turnover Rate" value={`${turnoverRate.toFixed(1)}%`} note={`${leavers.length} leaver(s) / avg headcount ${avgHeadcount.toFixed(1)}`} />
        <Kpi icon={<Calendar className="w-6 h-6" />} tone="bg-amber-50 text-amber-600" label="Retention Rate" value={`${retentionRate.toFixed(1)}%`} note={`${stayers} of ${startCount} staff at 1 Jan still employed`} />
        <Kpi icon={<UserPlus className="w-6 h-6" />} tone="bg-emerald-50 text-emerald-600" label="Hires" value={String(hires)} note={`Net change ${hires - leavers.length >= 0 ? "+" : ""}${hires - leavers.length}`} />
        <Kpi icon={<Users className="w-6 h-6" />} tone="bg-blue-50 text-blue-600" label="Headcount" value={`${startCount} → ${endCount}`} note={year === thisYear ? "1 Jan → today" : "1 Jan → 31 Dec"} />
      </div>

      {noExitDate.length > 0 && (
        <p className="text-sm font-bold text-amber-700 bg-amber-50 rounded-xl px-4 py-3">
          {noExitDate.length} resigned/terminated staff have no exit date and are not counted above: {noExitDate.slice(0, 5).map((s) => `${s.firstName} ${s.lastName}`).join(", ")}
          {noExitDate.length > 5 ? "…" : ""}. Add their end date in Employees &gt; Directory.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm space-y-6">
          <div>
            <h3 className="text-lg font-black text-slate-800 mb-4">Reasons for Leaving</h3>
            {leavers.length ? (
              <div className="space-y-4">
                {reasons.map((r) => (
                  <div key={r.reason}>
                    <div className="flex justify-between mb-1 text-sm">
                      <span className="font-bold text-slate-700">{r.reason}</span>
                      <span className="font-black text-slate-800">{r.count}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${r.color}`} style={{ width: `${Math.round((r.count / leavers.length) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No leavers in {year}.</p>
            )}
          </div>
          {byDept.length > 0 && (
            <div>
              <h3 className="text-lg font-black text-slate-800 mb-3">Leavers by Department</h3>
              <ul className="space-y-1 text-sm">
                {byDept.map((d) => (
                  <li key={d.name} className="flex justify-between">
                    <span className="font-bold text-slate-600">{d.name}</span>
                    <span className="font-black">{d.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {leavers.length > 0 && <p className="text-xs text-slate-500">Average tenure at exit: {avgLeaverTenure.toFixed(1)} yrs</p>}
        </div>

        <div className="lg:col-span-2 bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-200/60 bg-slate-50/50">
            <h3 className="text-lg font-black text-slate-800">Leavers in {year}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm" data-report="leavers">
              <thead>
                <tr className="border-b border-slate-200/60 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-6">Employee & Dept</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Tenure</th>
                  <th className="py-3 px-6 text-right">Exit Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leavers.length ? (
                  leavers.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-6">
                        <p className="font-bold text-slate-800">
                          {s.firstName} {s.lastName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {s.employeeNumber} · {deptLabel(s.department)}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded-lg">{s.status === "RESIGNED" ? "Resignation" : "Termination"}</span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-700">{tenureYrs(s).toFixed(1)} yrs</td>
                      <td className="py-3 px-6 text-right text-slate-600">{s.endDate!.toLocaleDateString("en-KE")}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-8 px-6 text-center text-slate-500 font-medium">
                      No leavers recorded in {year}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({ icon, tone, label, value, note }: { icon: React.ReactNode; tone: string; label: string; value: string; note: string }) {
  return (
    <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-start gap-4 print:shadow-none">
      <div className={`p-3 rounded-2xl ${tone}`}>{icon}</div>
      <div>
        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</p>
        <p className="text-2xl font-black text-slate-800">{value}</p>
        <p className="text-xs text-slate-500 mt-1">{note}</p>
      </div>
    </div>
  );
}
