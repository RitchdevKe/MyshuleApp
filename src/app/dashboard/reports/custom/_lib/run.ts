import prisma from "@/lib/prisma";
import { accountBalances } from "@/lib/ledger";

/** One table per data source of a custom report, always computed for a single school (tenantId). */
export type ReportTable = { source: string; title: string; columns: string[]; rows: (string | number)[][]; note?: string };

export const REPORT_SOURCES = ["Students", "Invoices", "Payments", "Expenses", "Attendance", "Exams"] as const;

const money = (n: number) => Math.round(n * 100) / 100;

async function students(tenantId: string): Promise<ReportTable> {
  const [active, enrollments] = await Promise.all([
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.studentEnrollment.findMany({
      where: { tenantId, student: { status: "ACTIVE" } },
      select: { studentId: true, class: { select: { name: true } } },
    }),
  ]);
  const byClass = new Map<string, Set<string>>();
  for (const e of enrollments) {
    const k = e.class?.name ?? "Unknown class";
    if (!byClass.has(k)) byClass.set(k, new Set());
    byClass.get(k)!.add(e.studentId);
  }
  const enrolled = new Set(enrollments.map((e) => e.studentId)).size;
  const rows: (string | number)[][] = [...byClass.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, s]) => [k, s.size]);
  if (active - enrolled > 0) rows.push(["Not enrolled in a class", active - enrolled]);
  rows.push(["Total active students", active]);
  return { source: "Students", title: "Active students by class", columns: ["Class", "Students"], rows };
}

async function invoices(tenantId: string): Promise<ReportTable> {
  const g = await prisma.invoice.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true }, _sum: { totalAmount: true, amountPaid: true, balanceDue: true } });
  return {
    source: "Invoices",
    title: "Invoices by status",
    columns: ["Status", "Invoices", "Billed", "Paid", "Balance"],
    rows: g.map((r) => [r.status, r._count._all, money(r._sum.totalAmount ?? 0), money(r._sum.amountPaid ?? 0), money(r._sum.balanceDue ?? 0)]),
  };
}

async function payments(tenantId: string): Promise<ReportTable> {
  const g = await prisma.payment.groupBy({ by: ["paymentMethod"], where: { tenantId }, _count: { _all: true }, _sum: { amount: true } });
  return { source: "Payments", title: "Payments by method", columns: ["Method", "Payments", "Amount"], rows: g.map((r) => [r.paymentMethod, r._count._all, money(r._sum.amount ?? 0)]) };
}

async function expenses(tenantId: string): Promise<ReportTable> {
  const bal = (await accountBalances(prisma, tenantId)).filter((a) => a.accountType === "EXPENSE" && (a.debit || a.credit));
  return {
    source: "Expenses",
    title: "Expenses by account (posted ledger)",
    columns: ["Account", "Amount"],
    rows: bal.map((a) => [`${a.accountCode} ${a.accountName}`, a.balance]),
    note: "From posted journal lines in the general ledger.",
  };
}

async function attendance(tenantId: string): Promise<ReportTable> {
  const g = await prisma.attendanceRecord.groupBy({ by: ["status"], where: { register: { tenantId } }, _count: { _all: true } });
  return { source: "Attendance", title: "Attendance records by status", columns: ["Status", "Records"], rows: g.map((r) => [r.status, r._count._all]) };
}

async function exams(tenantId: string): Promise<ReportTable> {
  const g = await prisma.examResult.groupBy({ by: ["examId"], where: { tenantId }, _count: { _all: true }, _avg: { numericScore: true } });
  const names = new Map((await prisma.exam.findMany({ where: { tenantId, id: { in: g.map((r) => r.examId) } }, select: { id: true, name: true } })).map((e) => [e.id, e.name]));
  return {
    source: "Exams",
    title: "Exam results by exam",
    columns: ["Exam", "Results", "Average score"],
    rows: g.map((r) => [names.get(r.examId) ?? "Unknown exam", r._count._all, r._avg.numericScore == null ? "-" : money(r._avg.numericScore)]),
  };
}

const RUNNERS: Record<string, (t: string) => Promise<ReportTable>> = {
  Students: students,
  Invoices: invoices,
  Payments: payments,
  Expenses: expenses,
  Attendance: attendance,
  Exams: exams,
};

export async function runSources(tenantId: string, sources: unknown): Promise<ReportTable[]> {
  const list = Array.isArray(sources) ? [...new Set(sources.filter((s): s is string => typeof s === "string" && s in RUNNERS))] : [];
  return Promise.all(list.map((s) => RUNNERS[s](tenantId)));
}
