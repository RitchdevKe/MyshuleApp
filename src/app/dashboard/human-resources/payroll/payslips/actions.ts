"use server";

import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";

/** Payslips of the signed-in school, newest run first (optionally one run). */
export async function getPayslips(runId?: string) {
  const { tenantId } = await getActor();
  const rows = await prisma.payslip.findMany({
    where: { tenantId, ...(runId ? { payrollRunId: runId } : {}) },
    select: {
      id: true, basicPay: true, allowances: true, deductions: true, netPay: true, breakdown: true, status: true,
      staff: { select: { firstName: true, lastName: true, employeeNumber: true, jobTitle: true, department: true } },
      payrollRun: { select: { id: true, period: true, date: true, status: true } },
    },
    orderBy: [{ payrollRun: { date: "desc" } }, { staff: { firstName: "asc" } }],
    take: 2000,
  });
  return rows.map((p) => ({ ...p, payrollRun: { ...p.payrollRun, date: p.payrollRun.date.toISOString().slice(0, 10) } }));
}

export async function getPayrollRunOptions() {
  const { tenantId } = await getActor();
  return prisma.payrollRun.findMany({ where: { tenantId }, select: { id: true, period: true, status: true }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 100 });
}
