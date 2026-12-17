"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

// Every insight here is a simple, real indicator computed from this school's records.
// Nothing is predicted or invented: when there is no data the card says so.

const OPEN_INVOICE = { notIn: ["CANCELLED", "DRAFT"] as ("CANCELLED" | "DRAFT")[] };
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;

type Severity = "critical" | "warning" | "positive" | "info";
type Category = "academic" | "finance" | "hr" | "operations" | "compliance";
type Alert = { id: string; severity: Severity; category: Category; title: string; detail: string; action: string; href: string; metric?: string };

function grade(mean: number) {
  if (mean >= 80) return "A"; if (mean >= 70) return "B+"; if (mean >= 60) return "B"; if (mean >= 50) return "C+"; if (mean >= 40) return "C"; return "D";
}

async function attendanceStats(tenantId: string, since: Date) {
  const rows = await prisma.attendanceRecord.findMany({
    where: { register: { tenantId, date: { gte: since } } },
    select: { studentId: true, status: true },
  });
  const per = new Map<string, { p: number; t: number }>();
  let present = 0;
  for (const r of rows) {
    const ok = r.status === "PRESENT" || r.status === "LATE" || r.status === "EXCUSED";
    if (ok) present++;
    const s = per.get(r.studentId) ?? { p: 0, t: 0 };
    s.t++; if (ok) s.p++;
    per.set(r.studentId, s);
  }
  const atRisk = [...per.values()].filter((s) => s.t >= 3 && s.p / s.t < 0.8).length;
  return { records: rows.length, rate: rows.length ? (present / rows.length) * 100 : null, atRisk };
}

export async function getAiInsights() {
  const tenantId = await requireTenantId();
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * 86400000);

  const [inv, overdue, students, staff, att, exam, draftPayroll, pendingLeave, pendingBudgets] = await Promise.all([
    prisma.invoice.aggregate({ where: { tenantId, status: OPEN_INVOICE }, _sum: { totalAmount: true, amountPaid: true, balanceDue: true } }),
    prisma.invoice.aggregate({ where: { tenantId, status: OPEN_INVOICE, balanceDue: { gt: 0 }, dueDate: { lt: now } }, _sum: { balanceDue: true }, _count: true }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.staff.count({ where: { tenantId, status: "ACTIVE" } }),
    attendanceStats(tenantId, since30),
    prisma.examResult.aggregate({ where: { tenantId, numericScore: { not: null } }, _avg: { numericScore: true }, _count: true }),
    prisma.payrollRun.count({ where: { tenantId, status: "DRAFT" } }),
    prisma.leaveRequest.count({ where: { tenantId, status: "Pending" } }),
    prisma.budgetApproval.count({ where: { tenantId, status: "PENDING" } }),
  ]);
  const debtors = await prisma.invoice.groupBy({ by: ["studentId"], where: { tenantId, status: OPEN_INVOICE, balanceDue: { gt: 0 } } });

  const billed = inv._sum.totalAmount ?? 0;
  const outstanding = inv._sum.balanceDue ?? 0;
  const collectionRate = billed > 0 ? ((inv._sum.amountPaid ?? 0) / billed) * 100 : null;
  const mean = exam._count > 0 ? exam._avg.numericScore ?? null : null;

  const alerts: Alert[] = [];

  alerts.push(outstanding > 0
    ? { id: "fees", severity: (overdue._sum.balanceDue ?? 0) > 0 ? "critical" : "warning", category: "finance", title: "Outstanding Fees",
        detail: `${debtors.length} student(s) owe ${kes(outstanding)}; ${kes(overdue._sum.balanceDue ?? 0)} of it is past the due date (${overdue._count} invoice(s)).`,
        action: "Open Debt Collection", href: "/dashboard/finance/collections/debt-collection", metric: kes(outstanding) }
    : { id: "fees", severity: "positive", category: "finance", title: billed > 0 ? "All Invoices Paid" : "No Invoices Yet",
        detail: billed > 0 ? "No invoice has a balance outstanding." : "No fee invoices have been raised.", action: "Open Finance", href: "/dashboard/finance/overview" });

  alerts.push(att.records === 0
    ? { id: "att", severity: "info", category: "academic", title: "No Attendance Marked (30 days)", detail: "No class registers were marked in the last 30 days, so attendance risk cannot be assessed.",
        action: "Mark Attendance", href: "/dashboard/student-life/attendance/daily" }
    : { id: "att", severity: att.atRisk > 0 ? "warning" : "positive", category: "academic",
        title: att.atRisk > 0 ? `${att.atRisk} Student(s) Below 80% Attendance` : "Attendance On Track",
        detail: `Last 30 days: ${att.rate!.toFixed(1)}% present across ${att.records.toLocaleString()} register entries. Students with 3+ entries under 80%: ${att.atRisk}.`,
        action: "Open Attendance", href: "/dashboard/student-life/attendance/overview", metric: `${att.rate!.toFixed(1)}%` });

  alerts.push(mean === null
    ? { id: "exam", severity: "info", category: "academic", title: "No Exam Scores Yet", detail: "No numeric exam results are recorded, so a school mean is not available.", action: "Open Assessment", href: "/dashboard/academics/assessment" }
    : { id: "exam", severity: "info", category: "academic", title: "School Mean Score", detail: `Mean of ${exam._count.toLocaleString()} recorded exam scores.`, action: "Open Assessment", href: "/dashboard/academics/assessment", metric: `${grade(mean)} (${mean.toFixed(1)})` });

  if (draftPayroll > 0) alerts.push({ id: "payroll", severity: "warning", category: "hr", title: "Payroll Awaiting Approval", detail: `${draftPayroll} payroll run(s) are still in draft.`, action: "Open Payroll", href: "/dashboard/human-resources", metric: `${draftPayroll}` });
  if (pendingLeave > 0) alerts.push({ id: "leave", severity: "warning", category: "hr", title: "Leave Requests Pending", detail: `${pendingLeave} staff leave request(s) await a decision.`, action: "Review Leave", href: "/dashboard/human-resources/attendance-leave/leave-requests", metric: `${pendingLeave}` });
  if (pendingBudgets > 0) alerts.push({ id: "budget", severity: "warning", category: "compliance", title: "Budgets Pending Approval", detail: `${pendingBudgets} budget approval(s) are pending.`, action: "Review Budgets", href: "/dashboard/finance/budget-planning/approvals", metric: `${pendingBudgets}` });

  const kpis = [
    { label: "Exam Mean", value: mean === null ? "No data" : `${grade(mean)} (${mean.toFixed(1)})` },
    { label: "Fees Paid of Billed", value: collectionRate === null ? "No invoices" : `${collectionRate.toFixed(1)}%` },
    { label: "Attendance (30 days)", value: att.rate === null ? "Not marked" : `${att.rate.toFixed(1)}%` },
    { label: "Active Students / Staff", value: `${students} / ${staff}` },
  ];

  const INTELLIGENCE_SECTIONS = [
    { id: "academic", title: "Academic Intelligence",
      insights: [{ text: mean === null ? "No exam scores recorded yet." : `School mean across ${exam._count} scores is ${mean.toFixed(1)} (${grade(mean)}).`, risk: "low" },
                 { text: att.rate === null ? "No attendance marked in the last 30 days." : `${att.atRisk} student(s) are under 80% attendance in the last 30 days.`, risk: att.atRisk > 0 ? "medium" : "low" }],
      kpi: { label: "School Mean", value: mean === null ? "N/A" : `${grade(mean)} (${mean.toFixed(1)})`, sub: `${exam._count} scores` } },
    { id: "finance", title: "Financial Intelligence",
      insights: [{ text: `${debtors.length} student(s) have an outstanding balance totalling ${kes(outstanding)}.`, risk: outstanding > 0 ? "high" : "low" },
                 { text: `${kes(overdue._sum.balanceDue ?? 0)} is overdue across ${overdue._count} invoice(s).`, risk: (overdue._sum.balanceDue ?? 0) > 0 ? "medium" : "low" }],
      kpi: { label: "Outstanding Fees", value: kes(outstanding), sub: `Billed ${kes(billed)}` } },
    { id: "hr", title: "HR Intelligence",
      insights: [{ text: `${staff} active staff; ${pendingLeave} leave request(s) pending.`, risk: pendingLeave > 0 ? "medium" : "low" },
                 { text: `${draftPayroll} payroll run(s) in draft.`, risk: draftPayroll > 0 ? "medium" : "low" }],
      kpi: { label: "Active Staff", value: `${staff}`, sub: "Status ACTIVE" } },
  ];

  return { ALERTS: alerts, INTELLIGENCE_SECTIONS, KPIS: kpis };
}

/** Answers a few questions from real data; anything else gets an honest "not available". */
export async function processAiQuery(query: string): Promise<string> {
  const tenantId = await requireTenantId();
  const q = query.toLowerCase();

  if (q.includes("defaulter") || q.includes("arrears") || q.includes("owe")) {
    const rows = await prisma.invoice.groupBy({ by: ["studentId"], where: { tenantId, status: OPEN_INVOICE, balanceDue: { gt: 0 } }, _sum: { balanceDue: true }, orderBy: { _sum: { balanceDue: "desc" } }, take: 10 });
    if (rows.length === 0) return "No student has an outstanding fee balance.";
    const names = await prisma.student.findMany({ where: { tenantId, id: { in: rows.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true, admissionNumber: true } });
    const by = new Map(names.map((n) => [n.id, n]));
    return "Top fee balances:\n" + rows.map((r, i) => { const s = by.get(r.studentId); return `${i + 1}. ${s ? `${s.firstName} ${s.lastName} (${s.admissionNumber})` : "Unknown"}: ${kes(r._sum.balanceDue ?? 0)}`; }).join("\n");
  }
  if (q.includes("absent") || q.includes("attendance")) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const recs = await prisma.attendanceRecord.groupBy({ by: ["status"], where: { register: { tenantId, date: { gte: today, lt: new Date(today.getTime() + 86400000) } } }, _count: true });
    if (recs.length === 0) return "No student attendance register has been marked today.";
    return "Today's student attendance:\n" + recs.map((r) => `${r.status}: ${r._count}`).join("\n");
  }
  if (q.includes("mean") || q.includes("performance") || q.includes("intervention")) {
    const a = await prisma.examResult.aggregate({ where: { tenantId, numericScore: { not: null } }, _avg: { numericScore: true }, _count: true });
    if (!a._count) return "No exam scores are recorded yet.";
    return `School mean across ${a._count} recorded scores: ${(a._avg.numericScore ?? 0).toFixed(1)}. See Academics > Assessment for class and subject breakdowns.`;
  }
  return "I can answer from this school's live data about: fee defaulters/arrears, today's attendance, and the exam mean. Predictions and free-form analysis are not available yet.";
}
