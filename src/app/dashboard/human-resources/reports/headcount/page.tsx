import React from "react";
import { Users, UserPlus, Heart, Briefcase } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { deptLabel, genderOf, YEAR_MS } from "../_shared";
import CsvButton from "../CsvButton";
import PrintButton from "../PrintButton";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = { ACTIVE: "Active", ON_LEAVE: "On leave", RESIGNED: "Resigned", TERMINATED: "Terminated" };
const GENDERS = ["Male", "Female", "Other", "Not recorded"] as const;

export default async function HeadcountPage() {
  const tenantId = await requireTenantId();
  const staff = await prisma.staff.findMany({
    where: { tenantId },
    select: { status: true, gender: true, hireDate: true, dateOfBirth: true, department: true },
  });

  const now = new Date();
  const current = staff.filter((s) => s.status === "ACTIVE" || s.status === "ON_LEAVE");
  const total = current.length;
  const byGender = (g: string, list = current) => list.filter((s) => genderOf(s.gender) === g).length;
  const avgTenure = total ? current.reduce((sum, s) => sum + Math.max(0, now.getTime() - s.hireDate.getTime()) / YEAR_MS, 0) / total : 0;
  const newHiresYTD = staff.filter((s) => s.hireDate.getFullYear() === now.getFullYear() && s.hireDate <= now).length;

  // Department x status/gender crosstab (gender counted among current staff).
  const depts = Array.from(new Set(staff.map((s) => s.department))).sort();
  const deptRows = depts
    .map((d) => {
      const all = staff.filter((s) => s.department === d);
      const cur = all.filter((s) => s.status === "ACTIVE" || s.status === "ON_LEAVE");
      return {
        name: deptLabel(d),
        current: cur.length,
        active: all.filter((s) => s.status === "ACTIVE").length,
        onLeave: all.filter((s) => s.status === "ON_LEAVE").length,
        resigned: all.filter((s) => s.status === "RESIGNED").length,
        terminated: all.filter((s) => s.status === "TERMINATED").length,
        male: byGender("Male", cur),
        female: byGender("Female", cur),
        otherGender: byGender("Other", cur) + byGender("Not recorded", cur),
        percent: total ? Math.round((cur.length / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.current - a.current);

  const statusRows = Object.keys(STATUS_LABEL).map((k) => ({ label: STATUS_LABEL[k], count: staff.filter((s) => s.status === k).length }));

  const ageGroups = [
    { range: "Under 26", min: 0, max: 25 },
    { range: "26-35", min: 26, max: 35 },
    { range: "36-45", min: 36, max: 45 },
    { range: "46-55", min: 46, max: 55 },
    { range: "56+", min: 56, max: 999 },
  ].map((g) => ({
    ...g,
    count: current.filter((s) => {
      if (!s.dateOfBirth) return false;
      const age = Math.floor((now.getTime() - s.dateOfBirth.getTime()) / YEAR_MS);
      return age >= g.min && age <= g.max;
    }).length,
  }));
  const noDob = current.filter((s) => !s.dateOfBirth).length;
  const maxAge = Math.max(1, ...ageGroups.map((g) => g.count));

  const csv = [
    ["Department", "Current staff", "Active", "On leave", "Resigned", "Terminated", "Male (current)", "Female (current)", "Other / not recorded (current)", "% of current"],
    ...deptRows.map((r) => [r.name, r.current, r.active, r.onLeave, r.resigned, r.terminated, r.male, r.female, r.otherGender, r.percent]),
    ["Total", total, ...["active", "onLeave", "resigned", "terminated", "male", "female", "otherGender"].map((k) => deptRows.reduce((s, r) => s + (r as unknown as Record<string, number>)[k], 0)), 100],
  ];

  return (
    <div className="space-y-6 print:space-y-4">
      <div className="flex justify-between items-center mb-2">
        <h2 className="text-lg font-black text-slate-800">Headcount & Demographics</h2>
        <div className="flex gap-2">
          <CsvButton filename={`headcount-${now.toISOString().slice(0, 10)}.csv`} rows={csv} disabled={!staff.length} />
          <PrintButton />
        </div>
      </div>
      <p className="hidden print:block text-xs text-slate-500">As at {now.toLocaleDateString("en-KE")}. Current staff = Active + On leave.</p>

      {staff.length === 0 ? (
        <div className="bg-white/80 border border-dashed border-slate-300 rounded-3xl p-10 text-center text-slate-500 font-medium">No staff records yet. Add staff in Employees &gt; Directory to see headcount.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 print:grid-cols-4 print:gap-3">
            <Kpi icon={<Users className="w-5 h-5" />} tone="bg-primary-100 text-primary-600" label="Current Staff" value={String(total)} note={`${statusRows[1].count} on leave`} />
            <Kpi icon={<Heart className="w-5 h-5" />} tone="bg-rose-100 text-rose-600" label="Male / Female" value={`${byGender("Male")} / ${byGender("Female")}`} note={byGender("Not recorded") + byGender("Other") ? `${byGender("Not recorded") + byGender("Other")} other / not recorded` : "Current staff"} />
            <Kpi icon={<Briefcase className="w-5 h-5" />} tone="bg-amber-100 text-amber-600" label="Average Tenure" value={`${avgTenure.toFixed(1)} yrs`} note="From hire date, current staff" />
            <Kpi icon={<UserPlus className="w-5 h-5" />} tone="bg-emerald-100 text-emerald-600" label="New Hires YTD" value={String(newHiresYTD)} note={`Hired in ${now.getFullYear()}`} />
          </div>

          <div className="bg-white/80 border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden print:shadow-none">
            <div className="p-6 border-b border-slate-200/60 bg-slate-50/50">
              <h3 className="text-lg font-black text-slate-800">Headcount by Department</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm" data-report="headcount-departments">
                <thead>
                  <tr className="border-b border-slate-200/60 text-xs font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-6">Department</th>
                    <th className="py-3 px-3 text-right">Current</th>
                    <th className="py-3 px-3 text-right">Active</th>
                    <th className="py-3 px-3 text-right">On leave</th>
                    <th className="py-3 px-3 text-right">Resigned</th>
                    <th className="py-3 px-3 text-right">Terminated</th>
                    <th className="py-3 px-3 text-right">Male</th>
                    <th className="py-3 px-3 text-right">Female</th>
                    <th className="py-3 px-3 text-right">Other / n.r.</th>
                    <th className="py-3 px-6 w-48">% of current</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deptRows.map((r) => (
                    <tr key={r.name}>
                      <td className="py-3 px-6 font-bold text-slate-800">{r.name}</td>
                      <td className="py-3 px-3 text-right font-black">{r.current}</td>
                      <td className="py-3 px-3 text-right">{r.active}</td>
                      <td className="py-3 px-3 text-right">{r.onLeave}</td>
                      <td className="py-3 px-3 text-right">{r.resigned}</td>
                      <td className="py-3 px-3 text-right">{r.terminated}</td>
                      <td className="py-3 px-3 text-right">{r.male}</td>
                      <td className="py-3 px-3 text-right">{r.female}</td>
                      <td className="py-3 px-3 text-right">{r.otherGender}</td>
                      <td className="py-3 px-6">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-primary-500 rounded-full" style={{ width: `${r.percent}%` }} />
                          </div>
                          <span className="text-xs font-bold text-slate-500 w-9 text-right">{r.percent}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t-2 border-slate-200 font-black">
                    <td className="py-3 px-6">Total</td>
                    <td className="py-3 px-3 text-right">{total}</td>
                    {(["active", "onLeave", "resigned", "terminated", "male", "female", "otherGender"] as const).map((k) => (
                      <td key={k} className="py-3 px-3 text-right">
                        {deptRows.reduce((s, r) => s + r[k], 0)}
                      </td>
                    ))}
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:grid-cols-3">
            <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm">
              <h3 className="text-lg font-black text-slate-800 mb-4">By Status (all records)</h3>
              <ul className="space-y-2 text-sm">
                {statusRows.map((s) => (
                  <li key={s.label} className="flex justify-between">
                    <span className="font-bold text-slate-600">{s.label}</span>
                    <span className="font-black text-slate-800">{s.count}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm">
              <h3 className="text-lg font-black text-slate-800 mb-4">By Gender (current)</h3>
              <ul className="space-y-2 text-sm">
                {GENDERS.map((g) => (
                  <li key={g} className="flex justify-between">
                    <span className="font-bold text-slate-600">{g}</span>
                    <span className="font-black text-slate-800">
                      {byGender(g)} <span className="text-xs text-slate-400">({total ? Math.round((byGender(g) / total) * 100) : 0}%)</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm flex flex-col">
              <h3 className="text-lg font-black text-slate-800 mb-4">Age Distribution (current)</h3>
              <div className="flex-grow flex items-end justify-between gap-2 h-40 border-b-2 border-slate-100 pb-2">
                {ageGroups.map((g) => (
                  <div key={g.range} className="flex flex-col items-center justify-end w-full h-full">
                    <span className="text-xs font-black text-slate-700 mb-1">{g.count}</span>
                    <div className="w-full max-w-[36px] bg-primary-300 rounded-t-lg" style={{ height: `${Math.round((g.count / maxAge) * 100)}%` }} />
                    <span className="text-[10px] font-bold text-slate-500 mt-2">{g.range}</span>
                  </div>
                ))}
              </div>
              {noDob > 0 && <p className="text-xs text-slate-400 mt-2">{noDob} staff without a date of birth are not shown.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ icon, tone, label, value, note }: { icon: React.ReactNode; tone: string; label: string; value: string; note: string }) {
  return (
    <div className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm print:shadow-none">
      <div className={`p-2.5 rounded-xl inline-block mb-4 ${tone}`}>{icon}</div>
      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">{label}</p>
      <p className="text-3xl font-black text-slate-800">{value}</p>
      <p className="text-xs font-bold text-slate-500 mt-2">{note}</p>
    </div>
  );
}
