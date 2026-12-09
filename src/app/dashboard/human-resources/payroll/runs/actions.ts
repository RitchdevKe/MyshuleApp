"use server";

import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getActor, stampCreate, stampUpdate, audit, type Actor } from "@/lib/ownership";
import { postPayrollRun, postPayrollPayment, reverseSource, LedgerError } from "@/lib/ledger";
import { computePayslip, runTotals, type PayslipBreakdown } from "../_lib/statutory";

export type Result = {
  success: true;
  id?: string;
  generated?: number;
  skipped?: number;
  entryNumber?: string;
  totals?: { gross: number; deductions: number; net: number };
} | { success: false; error: string; field?: string };
const TX = { maxWait: 15000, timeout: 30000 };

type Tx = Prisma.TransactionClient;

function parseDate(s: string) {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function periodTaken(tenantId: string, period: string, exceptId?: string) {
  return !!(await prisma.payrollRun.findFirst({
    where: { tenantId, period: { equals: period, mode: "insensitive" }, status: { not: "Cancelled" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  }));
}

/** Writes one payslip per active staff member on a salary structure. Returns counts. */
async function generatePayslips(tx: Tx, actor: Actor, runId: string, payDate: Date) {
  const [staff, rules, activeCount] = await Promise.all([
    tx.staff.findMany({
      where: { tenantId: actor.tenantId, status: "ACTIVE", salaryStructureId: { not: null }, hireDate: { lte: payDate } },
      select: { id: true, basicSalary: true, salaryStructure: { select: { baseRangeMin: true, name: true } } },
    }),
    tx.deduction.findMany({ where: { tenantId: actor.tenantId }, select: { name: true, type: true, amount: true, percentage: true } }),
    tx.staff.count({ where: { tenantId: actor.tenantId, status: "ACTIVE" } }),
  ]);
  const rows = staff
    .filter((s) => s.salaryStructure)
    .map((s) => {
      // The staff member's own basic salary; the structure minimum only when none is set.
      const own = s.basicSalary != null && s.basicSalary > 0;
      const b = computePayslip(own ? s.basicSalary! : s.salaryStructure!.baseRangeMin, rules);
      return {
        tenantId: actor.tenantId,
        ...stampCreate(actor),
        payrollRunId: runId,
        staffId: s.id,
        basicPay: b.basic,
        allowances: b.allowances,
        deductions: b.totalDeductions,
        netPay: b.net,
        breakdown: { ...b, structure: s.salaryStructure!.name, salarySource: own ? "staff" : "structure-minimum" } as unknown as Prisma.InputJsonValue,
        status: "Generated",
      };
    });
  if (rows.length) await tx.payslip.createMany({ data: rows });
  const sum = (k: "basicPay" | "allowances" | "deductions" | "netPay") => Math.round(rows.reduce((s, r) => s + r[k], 0) * 100) / 100;
  return {
    generated: rows.length,
    skipped: activeCount - rows.length,
    totals: { gross: Math.round((sum("basicPay") + sum("allowances")) * 100) / 100, deductions: sum("deductions"), net: sum("netPay") },
  };
}

function failure(e: unknown, fallback: string): Result {
  if (e instanceof LedgerError) return { success: false, error: e.message };
  console.error(fallback, e);
  return { success: false, error: fallback };
}

export async function createPayrollRun(input: { period: string; date: string }): Promise<Result> {
  const actor = await getActor();
  const period = (input.period ?? "").trim();
  const date = parseDate(input.date);
  if (!period) return { success: false, field: "period", error: "Period is required, e.g. November 2026." };
  if (period.length > 60) return { success: false, field: "period", error: "Period is too long." };
  if (!date) return { success: false, field: "date", error: "Choose a valid pay date." };
  try {
    if (await periodTaken(actor.tenantId, period)) return { success: false, field: "period", error: `A payroll run for "${period}" already exists. Cancel it first or use another period.` };
    const out = await prisma.$transaction(async (tx) => {
      const run = await tx.payrollRun.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), period, date, status: "Draft" } });
      const counts = await generatePayslips(tx, actor, run.id, date);
      if (!counts.generated) throw new LedgerError("No active staff are on a salary structure, so there is nobody to pay. Assign staff under Salary Structures first.");
      return { id: run.id, ...counts };
    }, TX);
    await audit(actor, "CREATE", "PayrollRun", out.id, { period, generated: out.generated, skipped: out.skipped });
    return { success: true, ...out };
  } catch (e) {
    return failure(e, "Could not create the payroll run.");
  }
}

async function draftRun(tenantId: string, id: string) {
  const run = await prisma.payrollRun.findFirst({ where: { id, tenantId }, select: { id: true, period: true, date: true, status: true } });
  if (!run) return { error: { success: false as const, error: "Payroll run not found." } };
  if (run.status !== "Draft") return { error: { success: false as const, error: `This run is ${run.status}; only Draft runs can be changed.` } };
  return { run };
}

export async function updatePayrollRun(id: string, input: { period: string; date: string }): Promise<Result> {
  const actor = await getActor();
  const period = (input.period ?? "").trim();
  const date = parseDate(input.date);
  if (!period) return { success: false, field: "period", error: "Period is required." };
  if (!date) return { success: false, field: "date", error: "Choose a valid pay date." };
  try {
    const { error } = await draftRun(actor.tenantId, id);
    if (error) return error;
    if (await periodTaken(actor.tenantId, period, id)) return { success: false, field: "period", error: `A payroll run for "${period}" already exists.` };
    const n = await prisma.payrollRun.updateMany({ where: { id, tenantId: actor.tenantId, status: "Draft" }, data: { period, date, ...stampUpdate(actor) } });
    if (!n.count) return { success: false, error: "This run was approved by someone else. Refresh the page." };
    await audit(actor, "UPDATE", "PayrollRun", id, { period, date: input.date });
    return { success: true, id };
  } catch (e) {
    return failure(e, "Could not update the payroll run.");
  }
}

/** Re-computes every payslip of a Draft run from current structures, staff and rules. */
export async function regeneratePayslips(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const { run, error } = await draftRun(actor.tenantId, id);
    if (error) return error;
    const counts = await prisma.$transaction(async (tx) => {
      const n = await tx.payrollRun.updateMany({ where: { id, tenantId: actor.tenantId, status: "Draft" }, data: stampUpdate(actor) });
      if (!n.count) throw new LedgerError("This run is no longer a draft.");
      await tx.payslip.deleteMany({ where: { payrollRunId: id, tenantId: actor.tenantId } });
      const c = await generatePayslips(tx, actor, id, run!.date);
      if (!c.generated) throw new LedgerError("No active staff are on a salary structure.");
      return c;
    }, TX);
    await audit(actor, "UPDATE", "PayrollRun", id, { regenerated: counts.generated, skipped: counts.skipped });
    return { success: true, id, ...counts };
  } catch (e) {
    return failure(e, "Could not regenerate payslips.");
  }
}

export async function deletePayrollRun(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const { run, error } = await draftRun(actor.tenantId, id);
    if (error) return { success: false, error: error.error + " Approved runs must be cancelled instead (that reverses the journals)." };
    const n = await prisma.payrollRun.deleteMany({ where: { id, tenantId: actor.tenantId, status: "Draft" } });
    if (!n.count) return { success: false, error: "Payroll run not found." };
    await audit(actor, "DELETE", "PayrollRun", id, { period: run!.period });
    return { success: true };
  } catch (e) {
    return failure(e, "Could not delete the payroll run.");
  }
}

/** Draft -> Approved, posting the payroll journal (Dr Salaries & Wages, Cr statutory payables + Net Pay) in the same transaction. */
export async function approvePayrollRun(id: string): Promise<Result> {
  const actor = await getActor();
  try {
    const { run, error } = await draftRun(actor.tenantId, id);
    if (error) return error;
    const entry = await prisma.$transaction(async (tx) => {
      const n = await tx.payrollRun.updateMany({ where: { id, tenantId: actor.tenantId, status: "Draft" }, data: { status: "Approved", ...stampUpdate(actor) } });
      if (!n.count) throw new LedgerError("This run was changed by someone else. Refresh the page.");
      const slips = await tx.payslip.findMany({ where: { payrollRunId: id, tenantId: actor.tenantId }, select: { breakdown: true } });
      if (!slips.length) throw new LedgerError("This run has no payslips. Regenerate it first.");
      const totals = runTotals(slips.map((s) => s.breakdown as unknown as PayslipBreakdown));
      await tx.payslip.updateMany({ where: { payrollRunId: id, tenantId: actor.tenantId }, data: { status: "Approved", ...stampUpdate(actor) } });
      return postPayrollRun(tx, actor, { id, period: run!.period, date: run!.date, totals });
    }, TX);
    await audit(actor, "APPROVE", "PayrollRun", id, { period: run!.period, journal: entry?.entryNumber ?? null });
    return { success: true, id, entryNumber: entry?.entryNumber };
  } catch (e) {
    return failure(e, "Could not approve the payroll run.");
  }
}

/** Approved -> Paid, posting Dr Net Salaries Payable / Cr Bank. */
export async function markPayrollPaid(id: string, input: { date: string; bankAccountId?: string | null }): Promise<Result> {
  const actor = await getActor();
  const date = parseDate(input.date);
  if (!date) return { success: false, field: "date", error: "Choose a valid payment date." };
  try {
    const run = await prisma.payrollRun.findFirst({ where: { id, tenantId: actor.tenantId }, select: { period: true, status: true } });
    if (!run) return { success: false, error: "Payroll run not found." };
    if (run.status !== "Approved") return { success: false, error: `Only Approved runs can be marked paid (this one is ${run.status}).` };
    let bankLedgerAccountId: string | null = null;
    if (input.bankAccountId) {
      const bank = await prisma.bankAccount.findFirst({ where: { id: input.bankAccountId, tenantId: actor.tenantId }, select: { chartOfAccountId: true } });
      if (!bank) return { success: false, field: "bankAccountId", error: "Bank account not found." };
      bankLedgerAccountId = bank.chartOfAccountId;
    }
    const entry = await prisma.$transaction(async (tx) => {
      const n = await tx.payrollRun.updateMany({ where: { id, tenantId: actor.tenantId, status: "Approved" }, data: { status: "Paid", ...stampUpdate(actor) } });
      if (!n.count) throw new LedgerError("This run was changed by someone else. Refresh the page.");
      const agg = await tx.payslip.aggregate({ where: { payrollRunId: id, tenantId: actor.tenantId }, _sum: { netPay: true } });
      await tx.payslip.updateMany({ where: { payrollRunId: id, tenantId: actor.tenantId }, data: { status: "Paid", ...stampUpdate(actor) } });
      return postPayrollPayment(tx, actor, { id, period: run.period, date, net: agg._sum.netPay ?? 0, bankLedgerAccountId, method: bankLedgerAccountId ? undefined : "BANK_TRANSFER" });
    }, TX);
    await audit(actor, "UPDATE", "PayrollRun", id, { status: "Paid", journal: entry?.entryNumber ?? null, bankAccountId: input.bankAccountId ?? null });
    return { success: true, id, entryNumber: entry?.entryNumber };
  } catch (e) {
    return failure(e, "Could not mark the run as paid.");
  }
}

/** Approved/Paid -> Cancelled: reverses the payment and payroll journals. */
export async function cancelPayrollRun(id: string, reason: string): Promise<Result> {
  const actor = await getActor();
  const why = (reason ?? "").trim();
  if (!why) return { success: false, field: "reason", error: "Give a reason for cancelling." };
  try {
    const run = await prisma.payrollRun.findFirst({ where: { id, tenantId: actor.tenantId }, select: { period: true, status: true } });
    if (!run) return { success: false, error: "Payroll run not found." };
    if (run.status === "Draft") return { success: false, error: "Draft runs are deleted, not cancelled." };
    if (run.status === "Cancelled") return { success: false, error: "This run is already cancelled." };
    await prisma.$transaction(async (tx) => {
      const n = await tx.payrollRun.updateMany({ where: { id, tenantId: actor.tenantId, status: { in: ["Approved", "Paid"] } }, data: { status: "Cancelled", ...stampUpdate(actor) } });
      if (!n.count) throw new LedgerError("This run was changed by someone else. Refresh the page.");
      await tx.payslip.updateMany({ where: { payrollRunId: id, tenantId: actor.tenantId }, data: { status: "Cancelled", ...stampUpdate(actor) } });
      await reverseSource(tx, actor, "PAYROLL_PAYMENT", id, `Payroll ${run.period} cancelled: ${why}`);
      await reverseSource(tx, actor, "PAYROLL_RUN", id, `Payroll ${run.period} cancelled: ${why}`);
    }, TX);
    await audit(actor, "UPDATE", "PayrollRun", id, { status: "Cancelled", reason: why, from: run.status });
    return { success: true, id };
  } catch (e) {
    return failure(e, "Could not cancel the payroll run.");
  }
}
