import React from "react";
import { GraduationCap, Calculator, Briefcase, Sparkles, FileText, ArrowRight, Activity, Calendar, Users } from "lucide-react";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { accountBalances } from "@/lib/ledger";

const kes = (n: number) => `KES ${Math.round(n).toLocaleString("en-KE")}`;

async function loadLanding(tenantId: string) {
  const term = await prisma.academicTerm.findFirst({
    where: { tenantId, isActiveTerm: true },
    select: { id: true, name: true, startDate: true, endDate: true, academicYear: { select: { name: true } } },
  });

  const [students, staff, att, results, customReports, recentDocs, ledgerTerm, ledgerAll] = await Promise.all([
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.staff.count({ where: { tenantId, status: "ACTIVE" } }),
    term
      ? prisma.attendanceRecord.groupBy({ by: ["status"], where: { register: { tenantId, academicTermId: term.id } }, _count: { _all: true } })
      : Promise.resolve([]),
    term
      ? prisma.examResult.findMany({
          where: { tenantId, numericScore: { not: null }, exam: { tenantId, academicTermId: term.id } },
          select: { numericScore: true, subject: { select: { name: true } } },
        })
      : Promise.resolve([]),
    prisma.customReport.findMany({ where: { tenantId }, orderBy: { updatedAt: "desc" }, take: 5, select: { id: true, name: true, type: true, updatedAt: true } }),
    prisma.studentDocument.groupBy({
      by: ["title"],
      where: { tenantId, fileUrl: { startsWith: "/dashboard/reports/academic/documents/print/" } },
      _count: { _all: true },
      _max: { uploadedAt: true },
      orderBy: { _max: { uploadedAt: "desc" } },
      take: 5,
    }),
    term ? accountBalances(prisma, tenantId, { from: term.startDate, to: term.endDate }) : Promise.resolve([]),
    accountBalances(prisma, tenantId),
  ]);

  const attTotal = att.reduce((s, a) => s + a._count._all, 0);
  const attPresent = att.filter(a => a.status === "PRESENT" || a.status === "LATE").reduce((s, a) => s + a._count._all, 0);
  const avgMark = results.length ? results.reduce((s, r) => s + r.numericScore!, 0) / results.length : null;

  const bySubject: Record<string, { t: number; n: number }> = {};
  results.forEach(r => { (bySubject[r.subject.name] ??= { t: 0, n: 0 }); bySubject[r.subject.name].t += r.numericScore!; bySubject[r.subject.name].n++; });
  const subjects = Object.entries(bySubject).map(([name, v]) => ({ name, avg: v.t / v.n })).sort((a, b) => a.avg - b.avg);

  const key = (rows: Awaited<ReturnType<typeof accountBalances>>, k: string) => rows.filter(r => r.systemKey === k).reduce((s, r) => s + r.balance, 0);

  return {
    term,
    students,
    staff,
    attendanceRate: attTotal ? (attPresent / attTotal) * 100 : null,
    attTotal,
    avgMark,
    resultCount: results.length,
    weakestSubject: subjects[0] ?? null,
    strongestSubject: subjects[subjects.length - 1] ?? null,
    feeIncomeTerm: key(ledgerTerm, "FEE_INCOME"),
    receivable: key(ledgerAll, "FEES_RECEIVABLE"),
    customReports,
    recentDocs,
  };
}

export default async function ReportCenterDashboard() {
  const tenantId = await requireTenantId();
  const d = await loadLanding(tenantId);

  const quickReports = [
    { name: "Academic Performance", icon: GraduationCap, color: "text-indigo-600", bg: "bg-indigo-50", href: "/dashboard/reports/academic/overview" },
    { name: "Fee Collection", icon: Calculator, color: "text-emerald-600", bg: "bg-emerald-50", href: "/dashboard/reports/financial" },
    { name: "Attendance", icon: Calendar, color: "text-blue-600", bg: "bg-blue-50", href: "/dashboard/reports/academic/attendance" },
    { name: "Enrollment", icon: Activity, color: "text-amber-600", bg: "bg-amber-50", href: "/dashboard/reports/operational" },
    { name: "Staff", icon: Briefcase, color: "text-rose-600", bg: "bg-rose-50", href: "/dashboard/reports/operational" },
  ];

  const kpis = [
    { label: "Active students", value: d.students.toLocaleString("en-KE"), icon: Users },
    { label: "Active staff", value: d.staff.toLocaleString("en-KE"), icon: Briefcase },
    { label: "Attendance (term)", value: d.attendanceRate == null ? "–" : `${d.attendanceRate.toFixed(1)}%`, icon: Calendar },
    { label: "Average mark (term)", value: d.avgMark == null ? "–" : `${d.avgMark.toFixed(1)}%`, icon: GraduationCap },
    { label: "Fee income (term, ledger)", value: kes(d.feeIncomeTerm), icon: Calculator },
    { label: "Fees receivable (ledger)", value: kes(d.receivable), icon: Calculator },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-12">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex flex-col justify-center bg-white/80 backdrop-blur-xl p-8 rounded-3xl border border-white/60 shadow-sm">
          <h1 className="text-3xl md:text-4xl font-black text-slate-800 tracking-tight">Report Center</h1>
          <p className="text-sm md:text-base text-slate-500 font-medium mt-2 max-w-2xl">
            {d.term
              ? <>Current term: <span className="font-bold text-indigo-600">{d.term.name} ({d.term.academicYear.name})</span> · {d.resultCount.toLocaleString("en-KE")} exam results and {d.attTotal.toLocaleString("en-KE")} roll-call records this term.</>
              : <>No active term is set. Set one in Settings &gt; Academic to see term figures.</>}
          </p>
          <div className="flex gap-4 mt-8">
            <Link href="/dashboard/reports/custom" className="bg-primary-900 hover:bg-secondary-500 text-white font-bold py-3 px-6 rounded-xl shadow-sm transition-colors flex items-center gap-2">
              <span className="text-xl leading-none">+</span> Create Report
            </Link>
            <Link href="/dashboard/reports/ai" className="bg-white/80 border border-primary-200 text-primary-900 font-bold py-3 px-6 rounded-xl shadow-sm hover:bg-secondary-500 hover:text-white transition-colors flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary-500" /> Ask MyShule
            </Link>
          </div>
        </div>

        <div className="lg:col-span-1 bg-gradient-to-br from-slate-800 to-slate-900 rounded-3xl p-6 text-white shadow-xl">
          <h3 className="text-xs font-black text-indigo-300 uppercase tracking-wider mb-6 flex items-center gap-2">
            <Sparkles className="w-4 h-4" /> This Term at a Glance
          </h3>
          <div className="space-y-4 text-sm text-slate-200">
            {d.weakestSubject ? (
              <p><strong className="text-white">{d.weakestSubject.name}</strong> has the lowest average ({d.weakestSubject.avg.toFixed(1)}%).</p>
            ) : <p>No exam results recorded for the current term yet.</p>}
            {d.strongestSubject && d.strongestSubject !== d.weakestSubject && (
              <p><strong className="text-white">{d.strongestSubject.name}</strong> has the highest average ({d.strongestSubject.avg.toFixed(1)}%).</p>
            )}
            <p>Attendance this term: <strong className="text-white">{d.attendanceRate == null ? "no roll calls yet" : `${d.attendanceRate.toFixed(1)}%`}</strong>.</p>
          </div>
          <Link href="/dashboard/reports/academic/overview" className="block text-center w-full mt-6 bg-white/10 hover:bg-white/20 text-white text-xs font-bold uppercase tracking-wider py-2.5 rounded-xl border border-white/10">
            Open Academic Reports
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpis.map(k => (
          <div key={k.label} className="bg-white/80 border border-slate-200/60 p-4 rounded-2xl shadow-sm text-center">
            <k.icon className="w-4 h-4 mx-auto text-indigo-500 mb-2" />
            <div className="text-xl font-black text-slate-800">{k.value}</div>
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 mt-1">{k.label}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-1 bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-6">Quick Reports</h3>
          <div className="space-y-3">
            {quickReports.map((report) => (
              <Link key={report.name} href={report.href} className="flex items-center justify-between p-3 bg-white/80 border border-slate-100 rounded-xl shadow-sm hover:shadow-md hover:bg-secondary-50 transition-all group">
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${report.bg} ${report.color}`}>
                    <report.icon className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-slate-700 text-sm">{report.name}</span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-secondary-500" />
              </Link>
            ))}
          </div>
        </div>

        <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="bg-amber-50/50 border border-amber-100 rounded-3xl p-6 shadow-sm">
            <h3 className="text-sm font-black text-amber-900 uppercase tracking-wider mb-6">Saved Custom Reports</h3>
            <div className="space-y-3">
              {d.customReports.length === 0 && <p className="text-sm text-slate-500">No saved reports yet. Use Create Report.</p>}
              {d.customReports.map(r => (
                <Link key={r.id} href="/dashboard/reports/custom" className="block p-3 bg-white/80 border border-amber-100/60 rounded-xl shadow-sm hover:shadow-md">
                  <h4 className="font-bold text-slate-800 text-sm mb-1">{r.name}</h4>
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 bg-amber-50 px-2 py-0.5 rounded">{r.type}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="bg-slate-50/50 border border-slate-200/60 rounded-3xl p-6 shadow-sm">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-6">Recently Generated Documents</h3>
            <div className="space-y-3">
              {d.recentDocs.length === 0 && <p className="text-sm text-slate-500">No documents generated yet.</p>}
              {d.recentDocs.map(r => (
                <Link key={r.title} href="/dashboard/reports/academic/documents" className="p-3 bg-white/80 border border-slate-100 rounded-xl shadow-sm flex items-center gap-3 hover:shadow-md">
                  <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0 text-slate-400">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">{r.title}</h4>
                    <span className="text-[10px] font-medium text-slate-500">
                      {r._count._all} documents · {r._max.uploadedAt?.toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
