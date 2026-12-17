"use server";

import prisma from "@/lib/prisma";
import { JournalStatus } from "@prisma/client";
import { requireTenantId } from "@/lib/tenant";
import { accountBalances, trialBalance } from "@/lib/ledger";

export type AccountTypeCategory = "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE";

export type AccountTypeSummary = {
  type: AccountTypeCategory;
  label: string;
  totalDebit: number;
  totalCredit: number;
  netBalance: number;
  accountCount: number;
  lineCount: number;
  color: string;
  bgColor: string;
  badgeBg: string;
  badgeText: string;
};

export type LedgerEntryItem = {
  id: string;
  date: string;
  rawDate: string;
  ref: string;
  accountCode: string;
  accountName: string;
  accountType: AccountTypeCategory;
  description: string;
  debit: number;
  credit: number;
  status: JournalStatus | string;
};

export type ChartOfAccountItem = {
  id: string;
  accountCode: string;
  accountName: string;
  accountType: AccountTypeCategory;
  description: string | null;
  isActive: boolean;
  totalDebit: number;
  totalCredit: number;
  balance: number;
  lineCount: number;
};

export type AccountingReportData = {
  summary: {
    totalAssets: number;
    totalLiabilities: number;
    totalEquity: number;
    totalRevenue: number;
    totalExpenses: number;
    netIncome: number;
    totalDebits: number;
    totalCredits: number;
    isBalanced: boolean;
    difference: number;
  };
  typeSummaries: Record<AccountTypeCategory, AccountTypeSummary>;
  typeSummaryList: AccountTypeSummary[];
  chartData: {
    name: string;
    type: AccountTypeCategory;
    balance: number;
    debit: number;
    credit: number;
    color: string;
  }[];
  monthlyTrends: {
    month: string;
    revenue: number;
    expenses: number;
    net: number;
    debits: number;
    credits: number;
  }[];
  ledgerEntries: LedgerEntryItem[];
  chartOfAccounts: ChartOfAccountItem[];
  metadata: {
    totalJournalEntries: number;
    totalJournalLines: number;
    totalAccounts: number;
    lastUpdated: string;
  };
};

const ACCOUNT_TYPE_CONFIG: Record<
  AccountTypeCategory,
  {
    label: string;
    color: string;
    bgColor: string;
    badgeBg: string;
    badgeText: string;
    normalBalance: "DEBIT" | "CREDIT";
  }
> = {
  ASSET: {
    label: "Assets",
    color: "#10b981", // emerald
    bgColor: "bg-emerald-50",
    badgeBg: "bg-emerald-100",
    badgeText: "text-emerald-700",
    normalBalance: "DEBIT",
  },
  LIABILITY: {
    label: "Liabilities",
    color: "#f59e0b", // amber
    bgColor: "bg-amber-50",
    badgeBg: "bg-amber-100",
    badgeText: "text-amber-700",
    normalBalance: "CREDIT",
  },
  EQUITY: {
    label: "Equity",
    color: "#8b5cf6", // purple
    bgColor: "bg-purple-50",
    badgeBg: "bg-purple-100",
    badgeText: "text-purple-700",
    normalBalance: "CREDIT",
  },
  REVENUE: {
    label: "Revenue",
    color: "#3b82f6", // blue
    bgColor: "bg-blue-50",
    badgeBg: "bg-blue-100",
    badgeText: "text-blue-700",
    normalBalance: "CREDIT",
  },
  EXPENSE: {
    label: "Expenses",
    color: "#f43f5e", // rose
    bgColor: "bg-rose-50",
    badgeBg: "bg-rose-100",
    badgeText: "text-rose-700",
    normalBalance: "DEBIT",
  },
};

// Fallback seed data in case database is freshly initialized or offline
export async function getAccountingReportData(): Promise<AccountingReportData> {
  const tenantId = await requireTenantId();
  const [balances, tb, dbLines, entryCount, lineCount] = await Promise.all([
    accountBalances(prisma, tenantId),
    trialBalance(prisma, tenantId),
    prisma.journalLine.findMany({
      where: { journalEntry: { tenantId, status: "POSTED" } },
      include: { journalEntry: true, account: true },
      orderBy: { journalEntry: { entryDate: "desc" } },
      take: 1000,
    }),
    prisma.journalEntry.count({ where: { tenantId, status: "POSTED" } }),
    prisma.journalLine.count({ where: { journalEntry: { tenantId, status: "POSTED" } } }),
  ]);

  const lineCounts = await prisma.journalLine.groupBy({
    by: ["chartOfAccountId"],
    where: { journalEntry: { tenantId, status: "POSTED" } },
    _count: { _all: true },
  });
  const countById = new Map(lineCounts.map((c) => [c.chartOfAccountId, c._count._all]));

  const chartOfAccounts: ChartOfAccountItem[] = balances.map((b) => ({
    id: b.id,
    accountCode: b.accountCode,
    accountName: b.accountName,
    accountType: b.accountType as AccountTypeCategory,
    description: null,
    isActive: b.isActive,
    totalDebit: b.debit,
    totalCredit: b.credit,
    balance: b.balance,
    lineCount: countById.get(b.id) ?? 0,
  }));

  const typeSummaries = {} as Record<AccountTypeCategory, AccountTypeSummary>;
  const typeSummaryList: AccountTypeSummary[] = [];
  (Object.keys(ACCOUNT_TYPE_CONFIG) as AccountTypeCategory[]).forEach((type) => {
    const cfg = ACCOUNT_TYPE_CONFIG[type];
    const accs = chartOfAccounts.filter((a) => a.accountType === type);
    const debit = r2(accs.reduce((s, a) => s + a.totalDebit, 0));
    const credit = r2(accs.reduce((s, a) => s + a.totalCredit, 0));
    const item: AccountTypeSummary = {
      type,
      label: cfg.label,
      totalDebit: debit,
      totalCredit: credit,
      netBalance: r2(cfg.normalBalance === "DEBIT" ? debit - credit : credit - debit),
      accountCount: accs.length,
      lineCount: accs.reduce((s, a) => s + a.lineCount, 0),
      color: cfg.color,
      bgColor: cfg.bgColor,
      badgeBg: cfg.badgeBg,
      badgeText: cfg.badgeText,
    };
    typeSummaries[type] = item;
    typeSummaryList.push(item);
  });

  // Monthly trends from all POSTED lines (aggregated in SQL-friendly form via the fetched window).
  const monthly = await prisma.$queryRaw<{ ym: string; atype: string; debit: number; credit: number }[]>`
    SELECT to_char(je."entryDate", 'YYYY-MM') AS ym, coa."accountType"::text AS atype,
           COALESCE(SUM(jl.debit),0)::float AS debit, COALESCE(SUM(jl.credit),0)::float AS credit
    FROM "JournalLine" jl
    JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
    JOIN "ChartOfAccount" coa ON coa.id = jl."chartOfAccountId"
    WHERE je."tenantId" = ${tenantId} AND je.status = 'POSTED'
    GROUP BY 1, 2 ORDER BY 1`;
  const monthMap = new Map<string, { month: string; revenue: number; expenses: number; debits: number; credits: number }>();
  for (const m of monthly) {
    const [y, mo] = m.ym.split("-").map(Number);
    const label = new Date(y, mo - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
    const row = monthMap.get(m.ym) ?? { month: label, revenue: 0, expenses: 0, debits: 0, credits: 0 };
    row.debits += m.debit;
    row.credits += m.credit;
    if (m.atype === "REVENUE") row.revenue += m.credit - m.debit;
    if (m.atype === "EXPENSE") row.expenses += m.debit - m.credit;
    monthMap.set(m.ym, row);
  }
  const monthlyTrends = Array.from(monthMap.values()).map((m) => ({
    month: m.month,
    revenue: r2(m.revenue),
    expenses: r2(m.expenses),
    net: r2(m.revenue - m.expenses),
    debits: r2(m.debits),
    credits: r2(m.credits),
  }));

  const ledgerEntries: LedgerEntryItem[] = dbLines.map((line) => {
    const d = new Date(line.journalEntry.entryDate);
    return {
      id: line.id,
      date: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      rawDate: d.toISOString(),
      ref: line.journalEntry.entryNumber,
      accountCode: line.account.accountCode,
      accountName: line.account.accountName,
      accountType: line.account.accountType as AccountTypeCategory,
      description: line.description || line.journalEntry.description || "",
      debit: line.debit,
      credit: line.credit,
      status: line.journalEntry.status,
    };
  });

  const totalRevenue = typeSummaries.REVENUE.netBalance;
  const totalExpenses = typeSummaries.EXPENSE.netBalance;
  const diff = r2(Math.abs(tb.totalDebit - tb.totalCredit));
  return {
    summary: {
      totalAssets: typeSummaries.ASSET.netBalance,
      totalLiabilities: typeSummaries.LIABILITY.netBalance,
      totalEquity: typeSummaries.EQUITY.netBalance,
      totalRevenue,
      totalExpenses,
      netIncome: r2(totalRevenue - totalExpenses),
      // Trial balance column totals (net per account), same as Finance > General Ledger.
      totalDebits: tb.totalDebit,
      totalCredits: tb.totalCredit,
      isBalanced: diff < 0.01,
      difference: diff,
    },
    typeSummaries,
    typeSummaryList,
    chartData: typeSummaryList.map((item) => ({
      name: item.label,
      type: item.type,
      balance: Math.max(0, item.netBalance),
      debit: item.totalDebit,
      credit: item.totalCredit,
      color: item.color,
    })),
    monthlyTrends,
    ledgerEntries,
    chartOfAccounts,
    metadata: {
      totalJournalEntries: entryCount,
      totalJournalLines: lineCount,
      totalAccounts: balances.length,
      lastUpdated: new Date().toISOString(),
    },
  };
}

function r2(n: number) {
  return Math.round(n * 100) / 100;
}
