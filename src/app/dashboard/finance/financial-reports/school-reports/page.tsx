import React from "react";
import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";
import { endOf, r2, resolvePeriod, startOf, yearOptions } from "../_lib/reports";
import ReportToolbar from "../_lib/ReportToolbar";
import { Kpi, money } from "../_lib/ui";

export const dynamic = "force-dynamic";

/** Fee billing and collection by term and class (from invoices, which post to Fees Receivable / Fee Income). */
export default async function SchoolReportsPage({ searchParams }: { searchParams: Promise<{ yearId?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const { tenantId } = await getActor();
  const years = await yearOptions(tenantId);
  const period = resolvePeriod(years, sp);
  const invoices = await prisma.invoice.findMany({
    where: { tenantId, status: { notIn: ["CANCELLED", "DRAFT"] }, issueDate: { gte: startOf(period.from), lte: endOf(period.to) } },
    select: {
      totalAmount: true, amountPaid: true, balanceDue: true, studentId: true,
      academicTerm: { select: { name: true, academicYear: { select: { name: true } } } },
      student: { select: { enrollments: { select: { class: { select: { name: true } }, academicYear: { select: { startDate: true } } }, orderBy: { academicYear: { startDate: "desc" } }, take: 1 } } },
    },
  });
  const groups = new Map<string, { term: string; cls: string; students: Set<string>; billed: number; paid: number; balance: number }>();
  for (const i of invoices) {
    const term = `${i.academicTerm.academicYear?.name ?? ""} ${i.academicTerm.name}`.trim();
    const cls = i.student.enrollments[0]?.class.name ?? "No class";
    const key = `${term}|${cls}`;
    const g = groups.get(key) ?? { term, cls, students: new Set<string>(), billed: 0, paid: 0, balance: 0 };
    g.students.add(i.studentId);
    g.billed += i.totalAmount;
    g.paid += i.amountPaid;
    g.balance += i.balanceDue;
    groups.set(key, g);
  }
  const rows = Array.from(groups.values()).sort((a, b) => a.term.localeCompare(b.term) || a.cls.localeCompare(b.cls, undefined, { numeric: true }));
  const tot = rows.reduce((a, r) => ({ billed: a.billed + r.billed, paid: a.paid + r.paid, balance: a.balance + r.balance }), { billed: 0, paid: 0, balance: 0 });
  const csv: (string | number)[][] = [["Term", "Class", "Students", "Billed", "Paid", "Balance", "Collection %"], ...rows.map((r) => [r.term, r.cls, r.students.size, r2(r.billed), r2(r.paid), r2(r.balance), r.billed ? ((r.paid / r.billed) * 100).toFixed(1) : "0"])];
  return (
    <div className="space-y-8">
      <ReportToolbar title="School Fee Report" subtitle={`Fees billed and collected by term and class for invoices issued ${period.label}.`} years={years} period={period} csv={csv} csvName="fees-by-class" />
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Kpi label="Billed" value={money(tot.billed)} />
        <Kpi label="Collected on invoices" value={money(tot.paid)} tone="emerald" />
        <Kpi label="Outstanding" value={money(tot.balance)} tone="rose" />
        <Kpi label="Collection rate" value={tot.billed ? `${((tot.paid / tot.billed) * 100).toFixed(1)}%` : "-"} tone="primary" />
      </div>
      <div className="rounded-3xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-primary-900 text-white text-xs uppercase"><tr><th className="px-6 py-3">Term</th><th className="px-6 py-3">Class</th><th className="px-6 py-3 text-right">Students</th><th className="px-6 py-3 text-right">Billed</th><th className="px-6 py-3 text-right">Paid</th><th className="px-6 py-3 text-right">Balance</th><th className="px-6 py-3 text-right">Collected</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? <tr><td colSpan={7} className="px-6 py-10 text-center text-slate-500">No invoices issued in this period.</td></tr> : rows.map((r) => (
              <tr key={`${r.term}|${r.cls}`}><td className="px-6 py-2">{r.term}</td><td className="px-6 py-2 font-semibold">{r.cls}</td><td className="px-6 py-2 text-right">{r.students.size}</td><td className="px-6 py-2 text-right">{money(r.billed)}</td><td className="px-6 py-2 text-right">{money(r.paid)}</td><td className="px-6 py-2 text-right">{money(r.balance)}</td><td className="px-6 py-2 text-right font-bold">{r.billed ? `${((r.paid / r.billed) * 100).toFixed(1)}%` : "-"}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
