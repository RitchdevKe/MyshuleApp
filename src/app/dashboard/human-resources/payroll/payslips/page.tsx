import React from "react";
import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";
import { getPayslips, getPayrollRunOptions } from "./actions";
import PayslipsClient from "./PayslipsClient";

export const metadata = {
  title: "Payslips | Payroll",
};

export default async function PayslipsPage({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { run } = await searchParams;
  const { tenantId } = await getActor();
  const runs = await getPayrollRunOptions();
  // Default to the latest run so the page stays light; "All runs" loads everything.
  const runId = run === "all" ? undefined : run && runs.some((r) => r.id === run) ? run : runs[0]?.id;
  const [payslips, tenant] = await Promise.all([
    runs.length ? getPayslips(runId) : Promise.resolve([]),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
  ]);

  return <PayslipsClient key={runId ?? "all"} initialPayslips={payslips} runs={runs} runId={runId ?? "all"} schoolName={tenant?.name ?? "School"} />;
}
