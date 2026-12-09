import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { cashLedgerAccounts, ledgerBalances, postedExpenses } from "../banking-cash/_lib/ledger-read";
import { cashMovements } from "../banking-cash/_lib/cash-movements";

/**
 * Finance Overview data (server-only; never exported as a server action because it takes a tenantId).
 * Fees come from invoices and receipts; cash, bank and expense figures come from POSTED journal lines.
 */
const LIVE_PAYMENT = { notIn: ["REVERSED", "FAILED"] as ("REVERSED" | "FAILED")[] };

export async function loadOverview(tenantId: string, year: string, term: string) {
  const terms = await prisma.academicTerm.findMany({ where: { tenantId }, include: { academicYear: { select: { name: true } } }, orderBy: { startDate: "asc" } });
  const years = Array.from(new Set(terms.map((t) => t.academicYear.name))).sort().reverse();
  const yearTerms = terms.filter((t) => t.academicYear.name === year);
  const selected = term === "all" ? yearTerms : yearTerms.filter((t) => t.name === term);

  const y = parseInt(year, 10) || new Date().getFullYear();
  const from = selected.length ? new Date(Math.min(...selected.map((t) => t.startDate.getTime()))) : new Date(y, 0, 1);
  const to = term === "all" || !selected.length ? new Date(y, 11, 31, 23, 59, 59, 999) : new Date(Math.max(...selected.map((t) => t.endDate.getTime())));

  const invWhere: Prisma.InvoiceWhereInput = { tenantId, status: { notIn: ["CANCELLED", "DRAFT"] }, academicTermId: { in: selected.map((t) => t.id) } };
  const now = new Date();
  const [inv, overdue, collected, expenses, cashAccts, cf, recentPayments, recentEntries, budgets] = await Promise.all([
    prisma.invoice.aggregate({ where: invWhere, _sum: { totalAmount: true, amountPaid: true, balanceDue: true }, _count: true }),
    prisma.invoice.aggregate({ where: { ...invWhere, balanceDue: { gt: 0 }, dueDate: { lt: now } }, _sum: { balanceDue: true }, _count: true }),
    prisma.payment.aggregate({ where: { tenantId, status: LIVE_PAYMENT, paymentDate: { gte: from, lte: to } }, _sum: { amount: true }, _count: true }),
    postedExpenses(tenantId, from, to),
    cashLedgerAccounts(tenantId),
    cashMovements(tenantId, from, to),
    prisma.payment.findMany({ where: { tenantId, status: LIVE_PAYMENT }, orderBy: { paymentDate: "desc" }, take: 8, select: { id: true, receiptNumber: true, amount: true, paymentDate: true, paymentMethod: true, student: { select: { firstName: true, lastName: true } } } }),
    prisma.journalEntry.findMany({ where: { tenantId, status: "POSTED" }, orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }], take: 8, select: { id: true, entryNumber: true, entryDate: true, description: true, sourceType: true, lines: { select: { debit: true } } } }),
    prisma.budget.findMany({ where: { tenantId, financialYear: { startDate: { lte: new Date(y, 6, 1) }, endDate: { gte: new Date(y, 6, 1) } } }, include: { departments: true, financialYear: true } }),
  ]);

  // Receivables aging on all open invoices of the selected period.
  const open = await prisma.invoice.findMany({ where: { ...invWhere, balanceDue: { gt: 0 } }, select: { id: true, invoiceNumber: true, dueDate: true, balanceDue: true, status: true, student: { select: { firstName: true, lastName: true } } }, orderBy: { balanceDue: "desc" } });
  const aging = { current: 0, d31_60: 0, d61_90: 0, over90: 0 };
  for (const i of open) {
    const days = Math.floor((now.getTime() - i.dueDate.getTime()) / 86400000);
    if (days <= 30) aging.current += i.balanceDue; else if (days <= 60) aging.d31_60 += i.balanceDue; else if (days <= 90) aging.d61_90 += i.balanceDue; else aging.over90 += i.balanceDue;
  }

  // Monthly: fee receipts recorded vs ledger cash in/out.
  const receipts = await prisma.payment.findMany({ where: { tenantId, status: LIVE_PAYMENT, paymentDate: { gte: from, lte: to } }, select: { amount: true, paymentDate: true } });
  const months = new Map<string, { month: string; receipts: number; ledgerIn: number; ledgerOut: number }>();
  for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.set(k, { month: d.toLocaleString("en-KE", { month: "short", year: "2-digit" }), receipts: 0, ledgerIn: 0, ledgerOut: 0 });
  }
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  receipts.forEach((p) => { const m = months.get(key(p.paymentDate)); if (m) m.receipts += p.amount; });
  cf.movements.forEach((mv) => { const m = months.get(key(mv.date)); if (m) { if (mv.net > 0) m.ledgerIn += mv.net; else m.ledgerOut -= mv.net; } });

  const balances = await ledgerBalances(tenantId, cashAccts.map((a) => a.id));
  const banks = await prisma.bankAccount.findMany({ where: { tenantId }, select: { id: true, bankName: true, accountName: true, accountNumber: true, isActive: true, chartOfAccountId: true } });

  const billed = inv._sum.totalAmount ?? 0;
  const paidOnInvoices = inv._sum.amountPaid ?? 0;
  const postedPayments = await prisma.journalEntry.count({ where: { tenantId, sourceType: "PAYMENT", status: "POSTED", reversalOfId: null } });
  const totalPayments = await prisma.payment.count({ where: { tenantId, status: LIVE_PAYMENT } });

  return {
    filters: { years: years.length ? years : [String(y)], terms: yearTerms.map((t) => t.name), year, term },
    period: { from: from.toISOString(), to: to.toISOString(), label: term === "all" ? `Year ${year}` : `${term} ${year}` },
    summary: {
      billed,
      invoices: inv._count,
      collected: collected._sum.amount ?? 0,
      receipts: collected._count,
      outstanding: inv._sum.balanceDue ?? 0,
      collectionRate: billed > 0 ? Math.round((paidOnInvoices / billed) * 1000) / 10 : null,
      overdueAmount: overdue._sum.balanceDue ?? 0,
      overdueCount: overdue._count,
      expenses,
      cashIn: cf.inflow,
      cashOut: cf.outflow,
      unpostedReceipts: Math.max(0, totalPayments - postedPayments),
    },
    monthly: Array.from(months.values()),
    aging: { ...aging, total: open.reduce((s, i) => s + i.balanceDue, 0), top: open.slice(0, 10).map((i) => ({ id: i.id, invoiceNumber: i.invoiceNumber, student: i.student ? `${i.student.firstName} ${i.student.lastName}` : "-", dueDate: i.dueDate.toISOString(), balanceDue: i.balanceDue, status: i.status })) },
    budgets: budgets.map((b) => ({ id: b.id, name: b.name, status: b.status, total: b.totalAmount, financialYear: b.financialYear.name, departments: b.departments.map((d) => ({ name: d.departmentName, allocated: d.allocatedAmount })) })),
    budgetActual: budgets[0] ? await postedExpenses(tenantId, budgets[0].financialYear.startDate, budgets[0].financialYear.endDate) : 0,
    cashAccounts: cashAccts.map((a) => ({ code: a.accountCode, name: a.accountName, balance: balances.get(a.id)?.balance ?? 0 })),
    banks: banks.map((b) => ({ id: b.id, name: `${b.bankName} - ${b.accountName}`, accountNumber: b.accountNumber, isActive: b.isActive, balance: b.chartOfAccountId ? balances.get(b.chartOfAccountId)?.balance ?? 0 : null })),
    recentPayments: recentPayments.map((p) => ({ id: p.id, receiptNumber: p.receiptNumber, amount: p.amount, date: p.paymentDate.toISOString(), method: p.paymentMethod, student: p.student ? `${p.student.firstName} ${p.student.lastName}` : "-" })),
    recentEntries: recentEntries.map((e) => ({ id: e.id, entryNumber: e.entryNumber, date: e.entryDate.toISOString(), description: e.description, sourceType: e.sourceType, amount: e.lines.reduce((s, l) => s + l.debit, 0) })),
  };
}

export type OverviewData = Awaited<ReturnType<typeof loadOverview>>;
