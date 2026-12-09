"use server";

import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";

/** Header numbers for the Payroll section, scoped to the signed-in school. */
export async function getPayrollLayoutStats() {
  const { tenantId } = await getActor();
  try {
    const [lastRun, lastPaid, activeStructures, draftRuns, unassignedStaff] = await Promise.all([
      prisma.payrollRun.findFirst({
        where: { tenantId, status: { not: "Cancelled" } },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        select: { period: true, status: true, payslips: { select: { basicPay: true, allowances: true } } },
      }),
      prisma.payrollRun.findFirst({
        where: { tenantId, status: "Paid" },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        select: { period: true, _count: { select: { payslips: true } } },
      }),
      prisma.salaryStructure.count({ where: { tenantId } }),
      prisma.payrollRun.count({ where: { tenantId, status: "Draft" } }),
      prisma.staff.count({ where: { tenantId, status: "ACTIVE", salaryStructureId: null } }),
    ]);
    return {
      lastRunTotal: lastRun ? lastRun.payslips.reduce((s, p) => s + p.basicPay + p.allowances, 0) : 0,
      lastRunLabel: lastRun ? `${lastRun.period} (${lastRun.status})` : "No runs yet",
      employeesPaid: lastPaid?._count.payslips ?? 0,
      employeesPaidLabel: lastPaid ? lastPaid.period : "No paid run yet",
      activeStructures,
      draftRuns,
      unassignedStaff,
    };
  } catch (error) {
    console.error("getPayrollLayoutStats", error);
    return { lastRunTotal: 0, lastRunLabel: "Unavailable", employeesPaid: 0, employeesPaidLabel: "Unavailable", activeStructures: 0, draftRuns: 0, unassignedStaff: 0 };
  }
}
