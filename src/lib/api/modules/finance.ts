import prisma from "@/lib/prisma";
import {
  ApiContext,
  ApiQueryParams,
  findStudentsByQuery,
  formatClassLabel,
  parsePositiveInt,
  startOfDay,
  strParam,
  studentLevelWhere,
  withShortCache,
} from "../context";

export async function getFinanceOverviewSummary(ctx: ApiContext, _params: ApiQueryParams) {
  const cacheKey = `fin:summary:${ctx.tenantId}:${ctx.level}`;

  return withShortCache(cacheKey, 30_000, async () => {
    const levelStudentFilter = studentLevelWhere(ctx.level);
    const todayStart = startOfDay();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [invoiceAgg, overdueCount, unpaidStudentsCount, todayPayments, weekPayments] =
      await Promise.all([
        prisma.invoice.aggregate({
          where: {
            tenantId: ctx.tenantId,
            status: { not: "CANCELLED" },
            ...(ctx.level !== "ALL" ? { student: levelStudentFilter } : {}),
          },
          _sum: { totalAmount: true, amountPaid: true, balanceDue: true },
          _count: true,
        }),
        prisma.invoice.count({
          where: {
            tenantId: ctx.tenantId,
            balanceDue: { gt: 0 },
            status: { in: ["UNPAID", "PARTIALLY_PAID"] },
            dueDate: { lt: new Date() },
            ...(ctx.level !== "ALL" ? { student: levelStudentFilter } : {}),
          },
        }),
        prisma.student.count({
          where: {
            tenantId: ctx.tenantId,
            status: "ACTIVE",
            ...levelStudentFilter,
            invoices: { some: { balanceDue: { gt: 0 }, status: { in: ["UNPAID", "PARTIALLY_PAID"] } } },
          },
        }),
        prisma.payment.aggregate({
          where: {
            tenantId: ctx.tenantId,
            status: "ALLOCATED",
            paymentDate: { gte: todayStart },
            ...(ctx.level !== "ALL" ? { student: levelStudentFilter } : {}),
          },
          _sum: { amount: true },
          _count: true,
        }),
        prisma.payment.aggregate({
          where: {
            tenantId: ctx.tenantId,
            status: "ALLOCATED",
            paymentDate: { gte: weekAgo },
            ...(ctx.level !== "ALL" ? { student: levelStudentFilter } : {}),
          },
          _sum: { amount: true },
          _count: true,
        }),
      ]);

    const totalInvoiced = invoiceAgg._sum.totalAmount || 0;
    const totalCollected = invoiceAgg._sum.amountPaid || 0;
    const totalOutstanding = invoiceAgg._sum.balanceDue || 0;
    const collectionRatePercent =
      totalInvoiced > 0 ? Math.round((totalCollected / totalInvoiced) * 1000) / 10 : 0;

    return {
      level: ctx.level,
      currency: "KES",
      totalInvoiced,
      totalCollected,
      totalOutstanding,
      collectionRatePercent,
      totalInvoicesCount: invoiceAgg._count,
      overdueInvoicesCount: overdueCount,
      studentsWithBalanceCount: unpaidStudentsCount,
      collectedToday: {
        amount: todayPayments._sum.amount || 0,
        paymentCount: todayPayments._count,
      },
      collectedLast7Days: {
        amount: weekPayments._sum.amount || 0,
        paymentCount: weekPayments._count,
      },
    };
  });
}

export async function getStudentFeeClearance(ctx: ApiContext, params: ApiQueryParams) {
  const query = strParam(params, "student") || strParam(params, "query") || "";
  const termFilter = strParam(params, "term");

  if (!query) {
    return { error: "Please provide a student name or admission number." };
  }

  const students = await findStudentsByQuery(ctx.tenantId, query, ctx.level, 5);
  if (students.length === 0) {
    return {
      query,
      matches: [],
      message: `No student found matching "${query}" in ${ctx.level === "ALL" ? "the school" : ctx.level}.`,
    };
  }

  const now = new Date();

  const matches = await Promise.all(
    students.map(async (student) => {
      const [invoices, payments] = await Promise.all([
        prisma.invoice.findMany({
          where: {
            tenantId: ctx.tenantId,
            studentId: student.id,
            status: { not: "CANCELLED" },
            ...(termFilter
              ? { academicTerm: { name: { contains: termFilter, mode: "insensitive" } } }
              : {}),
          },
          include: {
            academicTerm: { select: { name: true, isActiveTerm: true } },
            items: { select: { description: true, amount: true } },
          },
          orderBy: { issueDate: "desc" },
        }),
        prisma.payment.findMany({
          where: { tenantId: ctx.tenantId, studentId: student.id, status: "ALLOCATED" },
          orderBy: { paymentDate: "desc" },
          take: 5,
          select: {
            receiptNumber: true,
            amount: true,
            paymentDate: true,
            paymentMethod: true,
            referenceNumber: true,
          },
        }),
      ]);

      const totalInvoiced = invoices.reduce((s, inv) => s + inv.totalAmount, 0);
      const totalPaid = invoices.reduce((s, inv) => s + inv.amountPaid, 0);
      const balanceDue = invoices.reduce((s, inv) => s + inv.balanceDue, 0);
      const overdueInvoices = invoices.filter((inv) => inv.balanceDue > 0 && inv.dueDate < now);
      const overdueAmount = overdueInvoices.reduce((s, inv) => s + inv.balanceDue, 0);

      let clearanceStatus: "CLEARED" | "PARTIALLY_PAID" | "UNPAID" | "NO_INVOICES";
      if (invoices.length === 0) {
        clearanceStatus = "NO_INVOICES";
      } else if (balanceDue <= 0) {
        clearanceStatus = "CLEARED";
      } else if (totalPaid > 0) {
        clearanceStatus = "PARTIALLY_PAID";
      } else {
        clearanceStatus = "UNPAID";
      }

      return {
        studentName: `${student.firstName} ${student.lastName}`,
        admissionNumber: student.admissionNumber,
        class: formatClassLabel(student.enrollments[0]),
        cleared: invoices.length > 0 && balanceDue <= 0,
        clearanceStatus,
        currency: "KES",
        totalInvoiced,
        totalPaid,
        balanceDue,
        overdueAmount,
        overdueInvoiceCount: overdueInvoices.length,
        invoices: invoices.map((inv) => ({
          invoiceNumber: inv.invoiceNumber,
          term: inv.academicTerm.name,
          isActiveTerm: inv.academicTerm.isActiveTerm,
          totalAmount: inv.totalAmount,
          amountPaid: inv.amountPaid,
          balanceDue: inv.balanceDue,
          status: inv.status,
          dueDate: inv.dueDate.toISOString().split("T")[0],
          items: inv.items,
        })),
        recentPayments: payments.map((p) => ({
          receiptNumber: p.receiptNumber,
          amount: p.amount,
          date: p.paymentDate.toISOString().split("T")[0],
          method: p.paymentMethod,
          reference: p.referenceNumber,
        })),
      };
    })
  );

  return { query, matches };
}

export async function getFeeDebtors(ctx: ApiContext, params: ApiQueryParams) {
  const limit = parsePositiveInt(params.limit, 20, 100);
  const minBalance = Number(params.minBalance) || 1;
  const overdueOnly = String(params.overdueOnly) === "true";
  const className = strParam(params, "class") || strParam(params, "className");

  const levelFilter = studentLevelWhere(ctx.level);
  const invoices = await prisma.invoice.findMany({
    where: {
      tenantId: ctx.tenantId,
      balanceDue: { gt: 0 },
      status: { in: ["UNPAID", "PARTIALLY_PAID"] },
      ...(overdueOnly ? { dueDate: { lt: new Date() } } : {}),
      student: {
        ...levelFilter,
        ...(className
          ? { enrollments: { some: { class: { name: { contains: className, mode: "insensitive" } } } } }
          : {}),
      },
    },
    include: {
      student: {
        include: {
          enrollments: {
            include: { class: { select: { name: true } }, stream: { select: { name: true } } },
            take: 1,
          },
          parents: {
            include: { parent: { select: { firstName: true, lastName: true, phonePrimary: true } } },
            take: 1,
          },
        },
      },
    },
  });

  const byStudent = new Map<
    string,
    {
      studentName: string;
      admissionNumber: string;
      class: string;
      guardian: string | null;
      guardianPhone: string | null;
      totalInvoiced: number;
      totalPaid: number;
      balanceDue: number;
      invoiceCount: number;
    }
  >();

  for (const inv of invoices) {
    const cur = byStudent.get(inv.studentId) || {
      studentName: `${inv.student.firstName} ${inv.student.lastName}`,
      admissionNumber: inv.student.admissionNumber,
      class: formatClassLabel(inv.student.enrollments[0]),
      guardian: inv.student.parents[0]?.parent
        ? `${inv.student.parents[0].parent.firstName} ${inv.student.parents[0].parent.lastName}`
        : null,
      guardianPhone: inv.student.parents[0]?.parent?.phonePrimary || null,
      totalInvoiced: 0,
      totalPaid: 0,
      balanceDue: 0,
      invoiceCount: 0,
    };
    cur.totalInvoiced += inv.totalAmount;
    cur.totalPaid += inv.amountPaid;
    cur.balanceDue += inv.balanceDue;
    cur.invoiceCount++;
    byStudent.set(inv.studentId, cur);
  }

  const debtors = Array.from(byStudent.values())
    .filter((d) => d.balanceDue >= minBalance)
    .sort((a, b) => b.balanceDue - a.balanceDue);

  return {
    level: ctx.level,
    currency: "KES",
    totalDebtorsCount: debtors.length,
    totalArrears: debtors.reduce((s, d) => s + d.balanceDue, 0),
    topDebtors: debtors.slice(0, limit),
  };
}

export async function getFeeStructuresList(ctx: ApiContext, params: ApiQueryParams) {
  const className = strParam(params, "class") || strParam(params, "className");

  const structures = await prisma.feeStructure.findMany({
    where: {
      tenantId: ctx.tenantId,
      class: {
        ...(ctx.level !== "ALL" ? { branch: { levelTypes: { has: ctx.level } } } : {}),
        ...(className ? { name: { contains: className, mode: "insensitive" } } : {}),
      },
    },
    include: {
      class: { select: { name: true } },
      academicYear: { select: { name: true, isActiveYear: true } },
      items: { select: { name: true, amount: true } },
    },
    orderBy: { class: { name: "asc" } },
    take: 30,
  });

  return {
    currency: "KES",
    count: structures.length,
    feeStructures: structures.map((fs) => ({
      name: fs.name,
      class: fs.class.name,
      academicYear: fs.academicYear.name,
      isActiveYear: fs.academicYear.isActiveYear,
      totalAmount: fs.totalAmount,
      items: fs.items,
    })),
  };
}

export async function getRecentPayments(ctx: ApiContext, params: ApiQueryParams) {
  const days = parsePositiveInt(params.days, 7, 365);
  const method = strParam(params, "method")?.toUpperCase();
  const studentQuery = strParam(params, "student");
  const limit = parsePositiveInt(params.limit, 25, 100);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const payments = await prisma.payment.findMany({
    where: {
      tenantId: ctx.tenantId,
      paymentDate: { gte: since },
      ...(method ? { paymentMethod: method as any } : {}),
      ...(studentQuery
        ? {
            student: {
              OR: [
                { firstName: { contains: studentQuery, mode: "insensitive" } },
                { lastName: { contains: studentQuery, mode: "insensitive" } },
                { admissionNumber: { contains: studentQuery, mode: "insensitive" } },
              ],
            },
          }
        : ctx.level !== "ALL"
        ? { student: studentLevelWhere(ctx.level) }
        : {}),
    },
    include: {
      student: { select: { firstName: true, lastName: true, admissionNumber: true } },
      invoice: { select: { invoiceNumber: true } },
    },
    orderBy: { paymentDate: "desc" },
    take: limit,
  });

  const refundsCount = await prisma.refund.count({
    where: { tenantId: ctx.tenantId, refundDate: { gte: since } },
  });

  const byMethod: Record<string, number> = {};
  let totalAmount = 0;
  for (const p of payments) {
    if (p.status === "ALLOCATED") {
      totalAmount += p.amount;
      byMethod[p.paymentMethod] = (byMethod[p.paymentMethod] || 0) + p.amount;
    }
  }

  return {
    periodDays: days,
    currency: "KES",
    totalAmount,
    paymentCount: payments.length,
    refundsCount,
    byMethod,
    payments: payments.map((p) => ({
      receiptNumber: p.receiptNumber,
      date: p.paymentDate.toISOString().split("T")[0],
      studentName: p.student ? `${p.student.firstName} ${p.student.lastName}` : "Unassigned",
      admissionNumber: p.student?.admissionNumber || null,
      amount: p.amount,
      method: p.paymentMethod,
      status: p.status,
      invoiceNumber: p.invoice?.invoiceNumber || null,
      reference: p.referenceNumber,
    })),
  };
}

export async function getBankingAndCash(ctx: ApiContext, _params: ApiQueryParams) {
  const [bankAccounts, pettyCashAccounts] = await Promise.all([
    prisma.bankAccount.findMany({
      where: { tenantId: ctx.tenantId },
      include: {
        transactions: { select: { type: true, amount: true } },
      },
    }),
    prisma.pettyCashAccount.findMany({
      where: { tenantId: ctx.tenantId },
    }),
  ]);

  return {
    bankAccounts: bankAccounts.map((b) => {
      const net = b.transactions.reduce((acc, t) => (t.type === "IN" ? acc + t.amount : acc - t.amount), 0);
      return {
        bankName: b.bankName,
        accountName: b.accountName,
        accountNumber: b.accountNumber,
        currency: b.currency,
        isActive: b.isActive,
        netTransactionBalance: net,
        transactionCount: b.transactions.length,
      };
    }),
    pettyCashAccounts: pettyCashAccounts.map((p) => ({
      name: p.name,
      balance: p.balance,
      isActive: p.isActive,
    })),
  };
}

export async function getBudgetsSummary(ctx: ApiContext, _params: ApiQueryParams) {
  const [budgets, pendingApprovals] = await Promise.all([
    prisma.budget.findMany({
      where: { tenantId: ctx.tenantId },
      include: {
        financialYear: { select: { name: true } },
        departments: true,
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.budgetApproval.count({
      where: { tenantId: ctx.tenantId, status: "PENDING" },
    }),
  ]);

  return {
    pendingApprovals,
    budgets: budgets.map((b) => ({
      name: b.name,
      financialYear: b.financialYear.name,
      status: b.status,
      totalAmount: b.totalAmount,
      spentAmount: b.spentAmount,
      remainingAmount: b.totalAmount - b.spentAmount,
      departments: b.departments.map((d) => ({
        department: d.departmentName,
        allocated: d.allocatedAmount,
        spent: d.spentAmount,
      })),
    })),
  };
}
