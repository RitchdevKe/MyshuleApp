"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { accountBalances, trialBalance } from "@/lib/ledger";

export type StatementTransaction = {
  id: string;
  date: string;
  type: "INVOICE" | "PAYMENT";
  ref: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  status?: string;
  dueDate?: string;
};

export type StudentStatementSummary = {
  totalInvoiced: number;
  totalPaid: number;
  currentBalance: number;
  invoicesCount: number;
  paymentsCount: number;
};

export type StudentStatementData = {
  student: {
    id: string;
    admissionNumber: string;
    fullName: string;
    firstName: string;
    lastName: string;
    gender: string;
    status: string;
    className: string;
    streamName: string;
    sponsorName: string;
    sponsorPhone: string;
    sponsorAddress: string;
  };
  tenant: {
    id: string;
    name: string;
    domainPrefix: string;
    address: string;
    email: string;
    phone: string;
    motto: string;
    currency: string;
    logoUrl?: string | null;
  };
  transactions: StatementTransaction[];
  summary: StudentStatementSummary;
  generatedAt: string;
  startDate?: string | null;
  endDate?: string | null;
};

export type StudentOption = {
  id: string;
  admissionNumber: string;
  fullName: string;
  className: string;
  streamName: string;
  status: string;
};

export type FinancialStatementReport = {
  tenant: {
    name: string;
    address: string;
    email: string;
    phone: string;
    currency: string;
  };
  period: {
    yearName: string;
    termName: string;
    generatedAt: string;
  };
  incomeStatement: {
    revenues: { category: string; amount: number; percentage: number }[];
    expenses: { category: string; amount: number; percentage: number }[];
    totalRevenue: number;
    totalExpenses: number;
    grossProfit: number;
    netIncome: number;
  };
  balanceSheet: {
    assets: {
      currentAssets: { name: string; amount: number }[];
      nonCurrentAssets: { name: string; amount: number }[];
      totalAssets: number;
    };
    liabilities: {
      currentLiabilities: { name: string; amount: number }[];
      longTermLiabilities: { name: string; amount: number }[];
      totalLiabilities: number;
    };
    equity: {
      items: { name: string; amount: number }[];
      totalEquity: number;
    };
    totalLiabilitiesAndEquity: number;
  };
  trialBalance: {
    accounts: {
      code: string;
      name: string;
      type: string;
      debit: number;
      credit: number;
    }[];
    totalDebit: number;
    totalCredit: number;
    isBalanced: boolean;
  };
};

/**
 * Fetch all students with active enrollment details for statement selector
 */
export async function getStudentsList(): Promise<StudentOption[]> {
  try {
    const tenantId = await requireTenantId();
    const students = await prisma.student.findMany({
      where: { tenantId },
      select: {
        id: true,
        admissionNumber: true,
        firstName: true,
        lastName: true,
        status: true,
        enrollments: {
          take: 1,
          orderBy: { academicYear: { startDate: "desc" } },
          select: {
            class: { select: { name: true } },
            stream: { select: { name: true } },
          },
        },
      },
      orderBy: [
        { firstName: "asc" },
        { lastName: "asc" },
      ],
    });

    return students.map((s) => {
      const enrollment = s.enrollments[0];
      return {
        id: s.id,
        admissionNumber: s.admissionNumber,
        fullName: `${s.firstName} ${s.lastName}`.trim(),
        className: enrollment?.class?.name || "Unassigned",
        streamName: enrollment?.stream?.name || "",
        status: s.status,
      };
    });
  } catch (error) {
    console.error("Error fetching students list:", error);
    return [];
  }
}

/**
 * Fetch individual student statement with full ledger history
 */
export async function getStudentStatement(
  studentId: string,
  startDate?: string,
  endDate?: string
): Promise<StudentStatementData | null> {
  try {
    const tenantId = await requireTenantId();
    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
      include: {
        tenant: true,
        enrollments: {
          take: 1,
          orderBy: { academicYear: { startDate: "desc" } },
          include: {
            class: true,
            stream: true,
            academicYear: true,
          },
        },
        parents: {
          include: {
            parent: true,
          },
        },
        invoices: {
          where: {
            ...(startDate || endDate
              ? {
                  issueDate: {
                    ...(startDate ? { gte: new Date(startDate) } : {}),
                    ...(endDate ? { lte: new Date(endDate) } : {}),
                  },
                }
              : {}),
          },
          include: {
            items: true,
            academicTerm: true,
            payments: true,
          },
          orderBy: { issueDate: "asc" },
        },
        payments: {
          where: {
            ...(startDate || endDate
              ? {
                  paymentDate: {
                    ...(startDate ? { gte: new Date(startDate) } : {}),
                    ...(endDate ? { lte: new Date(endDate) } : {}),
                  },
                }
              : {}),
          },
          include: {
            recordedBy: {
              select: { email: true },
            },
          },
          orderBy: { paymentDate: "asc" },
        },
      },
    });

    if (!student) {
      return null;
    }

    const tenant = student.tenant;
    const sponsor = student.parents.find((p) => p.isFinancialSponsor) || student.parents[0];
    const enrollment = student.enrollments[0];

    // Combine invoices (Debits) and payments (Credits)
    const rawTransactions: Omit<StatementTransaction, "balance">[] = [];

    for (const inv of student.invoices) {
      const itemsList = inv.items.map((i) => `${i.description} (KSh ${i.amount.toLocaleString()})`).join("; ");
      const desc = itemsList ? `Invoice: ${itemsList}` : `Fee Assessment - ${inv.academicTerm?.name || "Term Fee"}`;

      rawTransactions.push({
        id: `inv-${inv.id}`,
        date: inv.issueDate.toISOString(),
        type: "INVOICE",
        ref: inv.invoiceNumber,
        description: desc,
        debit: Number(inv.totalAmount) || 0,
        credit: 0,
        status: inv.status,
        dueDate: inv.dueDate.toISOString(),
      });
    }

    for (const pay of student.payments) {
      const paymentRef = pay.referenceNumber ? ` [Ref: ${pay.referenceNumber}]` : "";
      const method = pay.paymentMethod.replace("_", " ");
      const desc = `Fee Payment (${method})${paymentRef}${pay.notes ? ` - ${pay.notes}` : ""}`;

      rawTransactions.push({
        id: `pay-${pay.id}`,
        date: pay.paymentDate.toISOString(),
        type: "PAYMENT",
        ref: pay.receiptNumber,
        description: desc,
        debit: 0,
        credit: Number(pay.amount) || 0,
        status: pay.status,
      });
    }

    // Sort chronologically ascending
    rawTransactions.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Calculate running balance
    let runningBalance = 0;
    let totalInvoiced = 0;
    let totalPaid = 0;

    const transactions: StatementTransaction[] = rawTransactions.map((tx) => {
      totalInvoiced += tx.debit;
      totalPaid += tx.credit;
      runningBalance = runningBalance + tx.debit - tx.credit;
      return {
        ...tx,
        balance: runningBalance,
      };
    });

    return {
      student: {
        id: student.id,
        admissionNumber: student.admissionNumber,
        fullName: `${student.firstName} ${student.lastName}`.trim(),
        firstName: student.firstName,
        lastName: student.lastName,
        gender: student.gender,
        status: student.status,
        className: enrollment?.class?.name || "Not Enrolled",
        streamName: enrollment?.stream?.name || "",
        sponsorName: sponsor?.parent ? `${sponsor.parent.firstName} ${sponsor.parent.lastName}`.trim() : "Parent / Sponsor",
        sponsorPhone: sponsor?.parent?.phonePrimary || "N/A",
        sponsorAddress: sponsor?.parent?.residentialAddress || "N/A",
      },
      tenant: {
        id: tenant?.id || "",
        name: tenant?.name || "",
        domainPrefix: tenant?.domainPrefix || "academy",
        address: tenant?.address || "",
        email: tenant?.contactEmail || "",
        phone: tenant?.contactPhone || "",
        motto: tenant?.motto || "",
        currency: "KES",
        logoUrl: tenant?.logoUrl || null,
      },
      transactions,
      summary: {
        totalInvoiced,
        totalPaid,
        currentBalance: runningBalance,
        invoicesCount: student.invoices.length,
        paymentsCount: student.payments.length,
      },
      generatedAt: new Date().toISOString(),
      startDate: startDate || null,
      endDate: endDate || null,
    };
  } catch (error) {
    console.error("Error generating student statement:", error);
    return null;
  }
}

/**
 * Fetch Institutional Financial Statements (Income Statement, Balance Sheet, Trial Balance)
 */
export async function getInstitutionalStatements(
  financialYearId?: string,
  academicTermId?: string
): Promise<FinancialStatementReport> {
  const tenantId = await requireTenantId();
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });

  // Period: a term (its dates) or a financial year; otherwise all time. Balance sheet is cumulative to the period end.
  let from: Date | undefined;
  let to: Date | undefined;
  let yearName = "All periods";
  let termName = "";
  if (academicTermId) {
    const term = await prisma.academicTerm.findFirst({
      where: { id: academicTermId, tenantId },
      select: { name: true, startDate: true, endDate: true, academicYear: { select: { name: true } } },
    });
    if (term) {
      from = term.startDate;
      to = term.endDate;
      termName = term.name;
      yearName = term.academicYear?.name ?? yearName;
    }
  } else if (financialYearId) {
    const fy = await prisma.financialYear.findFirst({ where: { id: financialYearId, tenantId } });
    if (fy) {
      from = fy.startDate;
      to = fy.endDate;
      yearName = fy.name;
    }
  }

  const [period, cumulative, tb] = await Promise.all([
    accountBalances(prisma, tenantId, { from, to }),
    accountBalances(prisma, tenantId, { to }),
    trialBalance(prisma, tenantId, { from, to }),
  ]);

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const pct = (amount: number, total: number) => (total > 0 ? Math.round((amount / total) * 100) : 0);

  // Income statement (period)
  const revAccs = period.filter((a) => a.accountType === "REVENUE" && a.balance !== 0);
  const expAccs = period.filter((a) => a.accountType === "EXPENSE" && a.balance !== 0);
  const totalRevenue = r2(revAccs.reduce((s, a) => s + a.balance, 0));
  const totalExpenses = r2(expAccs.reduce((s, a) => s + a.balance, 0));
  const revenues = revAccs.map((a) => ({ category: a.accountName, amount: a.balance, percentage: pct(a.balance, totalRevenue) }));
  const expenses = expAccs.map((a) => ({ category: a.accountName, amount: a.balance, percentage: pct(a.balance, totalExpenses) }));
  const netIncome = r2(totalRevenue - totalExpenses);

  // Balance sheet (cumulative to period end)
  const nonCurrent = /equipment|building|vehicle|furniture|fixed|land|property|bus|fleet|depreciation/i;
  const assets = cumulative.filter((a) => a.accountType === "ASSET" && a.balance !== 0);
  const currentAssets = assets.filter((a) => !nonCurrent.test(a.accountName)).map((a) => ({ name: a.accountName, amount: a.balance }));
  const nonCurrentAssets = assets.filter((a) => nonCurrent.test(a.accountName)).map((a) => ({ name: a.accountName, amount: a.balance }));
  const totalAssets = r2(assets.reduce((s, a) => s + a.balance, 0));
  const liabs = cumulative.filter((a) => a.accountType === "LIABILITY" && a.balance !== 0);
  const currentLiabilities = liabs.map((a) => ({ name: a.accountName, amount: a.balance }));
  const totalLiabilities = r2(liabs.reduce((s, a) => s + a.balance, 0));
  const cumRevenue = cumulative.filter((a) => a.accountType === "REVENUE").reduce((s, a) => s + a.balance, 0);
  const cumExpense = cumulative.filter((a) => a.accountType === "EXPENSE").reduce((s, a) => s + a.balance, 0);
  const equityItems = cumulative
    .filter((a) => a.accountType === "EQUITY" && a.balance !== 0)
    .map((a) => ({ name: a.accountName, amount: a.balance }));
  equityItems.push({ name: "Surplus / (Deficit) to date", amount: r2(cumRevenue - cumExpense) });
  const totalEquity = r2(equityItems.reduce((s, e) => s + e.amount, 0));

  const typeLabel: Record<string, string> = { ASSET: "Asset", LIABILITY: "Liability", EQUITY: "Equity", REVENUE: "Revenue", EXPENSE: "Expense" };

  return {
    tenant: {
      name: tenant?.name ?? "",
      address: (tenant as { address?: string | null } | null)?.address ?? "",
      email: (tenant as { contactEmail?: string | null } | null)?.contactEmail ?? "",
      phone: (tenant as { contactPhone?: string | null } | null)?.contactPhone ?? "",
      currency: "KES",
    },
    period: { yearName, termName, generatedAt: new Date().toISOString() },
    incomeStatement: { revenues, expenses, totalRevenue, totalExpenses, grossProfit: totalRevenue, netIncome },
    balanceSheet: {
      assets: { currentAssets, nonCurrentAssets, totalAssets },
      liabilities: { currentLiabilities, longTermLiabilities: [], totalLiabilities },
      equity: { items: equityItems, totalEquity },
      totalLiabilitiesAndEquity: r2(totalLiabilities + totalEquity),
    },
    trialBalance: {
      accounts: tb.rows.map((r) => ({ code: r.accountCode, name: r.accountName, type: typeLabel[r.accountType] ?? r.accountType, debit: r.netDebit, credit: r.netCredit })),
      totalDebit: tb.totalDebit,
      totalCredit: tb.totalCredit,
      isBalanced: tb.balanced,
    },
  };
}

/**
 * Initial data bundle for Server Component page.tsx
 */
export async function getInitialStatementsData() {
  const [students, institutionalReport] = await Promise.all([
    getStudentsList(),
    getInstitutionalStatements(),
  ]);

  let initialStudentStatement: StudentStatementData | null = null;
  if (students.length > 0) {
    initialStudentStatement = await getStudentStatement(students[0].id);
  }

  return {
    students,
    initialStudentStatement,
    institutionalReport,
  };
}
