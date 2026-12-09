import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import RunsClient, { type RunRow } from "./RunsClient";

export default async function PayrollRunsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const sp = await searchParams;
  const { tenantId } = await getActor();
  const [runs, banks, activeStaff, eligibleStaff] = await Promise.all([
    prisma.payrollRun.findMany({
      where: { tenantId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 100,
      select: {
        id: true, period: true, date: true, status: true, createdById: true, updatedById: true,
        payslips: { select: { basicPay: true, allowances: true, deductions: true, netPay: true } },
      },
    }),
    prisma.bankAccount.findMany({ where: { tenantId, isActive: true }, select: { id: true, bankName: true, accountName: true, accountNumber: true }, orderBy: { bankName: "asc" } }),
    prisma.staff.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.staff.count({ where: { tenantId, status: "ACTIVE", salaryStructureId: { not: null } } }),
  ]);
  const ids = runs.map((r) => r.id);
  const [entries, names] = await Promise.all([
    ids.length
      ? prisma.journalEntry.findMany({
          where: { tenantId, sourceType: { in: ["PAYROLL_RUN", "PAYROLL_PAYMENT"] }, sourceId: { in: ids } },
          select: { sourceId: true, sourceType: true, entryNumber: true, reversalOfId: true },
          orderBy: { entryNumber: "asc" },
        })
      : Promise.resolve([]),
    userNames(tenantId, runs.flatMap((r) => [r.createdById, r.updatedById])),
  ]);

  const rows: RunRow[] = runs.map((r) => {
    const sum = (k: "basicPay" | "allowances" | "deductions" | "netPay") => r.payslips.reduce((s, p) => s + p[k], 0);
    return {
      id: r.id,
      period: r.period,
      date: r.date.toISOString().slice(0, 10),
      status: r.status,
      employees: r.payslips.length,
      gross: sum("basicPay") + sum("allowances"),
      deductions: sum("deductions"),
      net: sum("netPay"),
      journals: entries.filter((e) => e.sourceId === r.id).map((e) => `${e.entryNumber}${e.reversalOfId ? " (reversal)" : e.sourceType === "PAYROLL_PAYMENT" ? " (payment)" : ""}`),
      addedBy: r.createdById ? names.get(r.createdById) ?? null : null,
      updatedBy: r.updatedById ? names.get(r.updatedById) ?? null : null,
    };
  });

  return <RunsClient initialRuns={rows} banks={banks} activeStaff={activeStaff} eligibleStaff={eligibleStaff} openNew={sp.new === "1"} />;
}
