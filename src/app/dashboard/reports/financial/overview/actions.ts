"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { accountBalances } from "@/lib/ledger";

export interface FinancialOverviewData {
  metrics: {
    totalRevenue: number;
    totalExpenses: number;
    netPosition: number;
    feesCollected: number;
    outstandingFees: number;
    collectionRate: number;
    outstandingRate: number;
    totalInvoiced: number;
    invoiceCount: number;
    paidInvoiceCount: number;
    unpaidInvoiceCount: number;
  };
  aging: {
    bracket0to30: { amount: number; count: number; percentage: number };
    bracket31to60: { amount: number; count: number; percentage: number };
    bracket61to90: { amount: number; count: number; percentage: number };
    bracket90Plus: { amount: number; count: number; percentage: number };
    totalArrears: number;
  };
  budgetVariances: Array<{
    id: string;
    department: string;
    budget: number;
    actual: number;
    variance: number;
    variancePercent: number;
    status: "Over Budget" | "On Track" | "Under Budget";
    utilization: number;
  }>;
  revenueStreams: Array<{
    category: string;
    amount: number;
    percentage: number;
  }>;
  overdueAccounts: Array<{
    id: string;
    invoiceNumber: string;
    studentName: string;
    studentAdmission: string;
    className: string;
    balanceDue: number;
    totalAmount: number;
    dueDate: string;
    daysOverdue: number;
    status: string;
  }>;
  recentPayments: Array<{
    id: string;
    receiptNumber: string;
    studentName: string;
    amount: number;
    paymentDate: string;
    paymentMethod: string;
    referenceNumber: string | null;
    invoiceNumber: string | null;
  }>;
  monthlyTrends: Array<{
    month: string;
    revenue: number;
    collections: number;
    expenses: number;
  }>;
}

export interface FilterOptions {
  years: Array<{ id: string; name: string; isActive: boolean }>;
  terms: Array<{ id: string; name: string; isActive: boolean; yearId: string }>;
}

async function getTenantId(): Promise<string> {
  return requireTenantId();
}

export async function getOverviewFilterOptions(): Promise<FilterOptions> {
  try {
    const tenantId = await getTenantId();

    const [years, terms] = await Promise.all([
      prisma.academicYear.findMany({
        where: { tenantId },
        orderBy: { startDate: "desc" },
        select: { id: true, name: true, isActiveYear: true },
      }),
      prisma.academicTerm.findMany({
        where: { tenantId },
        orderBy: { startDate: "desc" },
        select: { id: true, name: true, isActiveTerm: true, academicYearId: true },
      }),
    ]);

    return {
      years: years.map((y) => ({ id: y.id, name: y.name, isActive: y.isActiveYear })),
      terms: terms.map((t) => ({ id: t.id, name: t.name, isActive: t.isActiveTerm, yearId: t.academicYearId })),
    };
  } catch (error) {
    console.error("Error fetching financial filter options:", error);
    return {
      years: [],
      terms: [],
    };
  }
}

export async function getFinancialOverviewData(
  termId?: string,
  yearId?: string
): Promise<FinancialOverviewData> {
  try {
    const tenantId = await getTenantId();

    // 1. Fetch Invoices with students and items
    const invoiceWhere: any = {
      tenantId,
      status: { not: "CANCELLED" },
    };

    if (termId && termId !== "all") {
      invoiceWhere.academicTermId = termId;
    } else if (yearId && yearId !== "all") {
      invoiceWhere.academicTerm = { academicYearId: yearId };
    }

    const invoices = await prisma.invoice.findMany({
      where: invoiceWhere,
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            admissionNumber: true,
            enrollments: {
              take: 1,
              orderBy: { id: "desc" },
              select: {
                class: {
                  select: { name: true },
                },
              },
            },
          },
        },
        items: true,
      },
      orderBy: { issueDate: "desc" },
    });

    // 2. Fetch Payments
    const paymentWhere: any = {
      tenantId,
      status: { notIn: ["FAILED", "REVERSED"] },
    };

    if (termId && termId !== "all") {
      paymentWhere.invoice = { academicTermId: termId };
    } else if (yearId && yearId !== "all") {
      paymentWhere.invoice = { academicTerm: { academicYearId: yearId } };
    }

    const payments = await prisma.payment.findMany({
      where: paymentWhere,
      include: {
        student: {
          select: {
            firstName: true,
            lastName: true,
            admissionNumber: true,
          },
        },
        invoice: {
          select: {
            invoiceNumber: true,
          },
        },
      },
      orderBy: { paymentDate: "desc" },
    });

    // 3. Income and expenses from the double-entry ledger (same as Finance > Financial Reports)
    const ledger = await accountBalances(prisma, tenantId);

    // 4. Fetch Purchase Orders (Operational Expenditures)
    const purchaseOrders = await prisma.purchaseOrder.findMany({
      where: {
        tenantId,
        status: { not: "CANCELLED" },
      },
    });

    // 5. Fetch Department Budgets
    const departmentBudgets = await prisma.departmentBudget.findMany({
      where: {
        budget: {
          tenantId,
        },
      },
      include: {
        budget: true,
      },
    });

    // -------------------------------------------------------------
    // CALCULATIONS & METRICS
    // -------------------------------------------------------------

    // Total Invoiced and Collections
    const totalInvoiced = invoices.reduce((sum, inv) => sum + (inv.totalAmount || 0), 0);
    const invoicePaidSum = invoices.reduce((sum, inv) => sum + (inv.amountPaid || 0), 0);
    const paymentsSum = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
    const feesCollected = invoicePaidSum;
    void paymentsSum;
    const outstandingFees = invoices.reduce(
      (sum, inv) => sum + (inv.balanceDue > 0 ? inv.balanceDue : 0),
      0
    );

    // Journal revenue vs expenses
    const journalRevenue = ledger.filter((a) => a.accountType === "REVENUE").reduce((t, a) => t + a.balance, 0);
    const journalExpenses = ledger.filter((a) => a.accountType === "EXPENSE").reduce((t, a) => t + a.balance, 0);

    const totalPoSpend = purchaseOrders.reduce((sum, po) => sum + (po.totalAmount || 0), 0);
    const totalBudgetSpend = departmentBudgets.reduce((sum, b) => sum + (b.spentAmount || 0), 0);

    // Revenue/expenses: ledger income statement (POSTED journals). Invoices/payments only for fee figures.
    void totalPoSpend;
    void totalBudgetSpend;
    const totalRevenue = Math.round(journalRevenue * 100) / 100;
    const totalExpenses = Math.round(journalExpenses * 100) / 100;

    const netPosition = totalRevenue - totalExpenses;
    const collectionRate = totalInvoiced > 0 ? Math.round((feesCollected / totalInvoiced) * 100) : 0;
    const outstandingRate = totalInvoiced > 0 ? Math.round((outstandingFees / totalInvoiced) * 100) : 0;

    const paidInvoiceCount = invoices.filter((i) => i.status === "PAID").length;
    const unpaidInvoiceCount = invoices.filter(
      (i) => i.status === "UNPAID" || i.status === "PARTIALLY_PAID" || i.balanceDue > 0
    ).length;

    // -------------------------------------------------------------
    // FEE ARREARS AGING
    // -------------------------------------------------------------
    const now = new Date();
    let b0to30Amount = 0;
    let b0to30Count = 0;
    let b31to60Amount = 0;
    let b31to60Count = 0;
    let b61to90Amount = 0;
    let b61to90Count = 0;
    let b90PlusAmount = 0;
    let b90PlusCount = 0;

    const overdueAccounts: FinancialOverviewData["overdueAccounts"] = [];

    for (const inv of invoices) {
      if (inv.balanceDue > 0) {
        const dueDate = new Date(inv.dueDate);
        const diffMs = now.getTime() - dueDate.getTime();
        const diffDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));

        if (diffDays <= 30) {
          b0to30Amount += inv.balanceDue;
          b0to30Count++;
        } else if (diffDays <= 60) {
          b31to60Amount += inv.balanceDue;
          b31to60Count++;
        } else if (diffDays <= 90) {
          b61to90Amount += inv.balanceDue;
          b61to90Count++;
        } else {
          b90PlusAmount += inv.balanceDue;
          b90PlusCount++;
        }

        const studentClass = inv.student?.enrollments?.[0]?.class?.name || "Standard";

        overdueAccounts.push({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          studentName: inv.student ? `${inv.student.firstName} ${inv.student.lastName}` : "Unknown Student",
          studentAdmission: inv.student?.admissionNumber || "N/A",
          className: studentClass,
          balanceDue: inv.balanceDue,
          totalAmount: inv.totalAmount,
          dueDate: inv.dueDate.toISOString().split("T")[0],
          daysOverdue: diffDays,
          status: inv.status,
        });
      }
    }

    overdueAccounts.sort((a, b) => b.balanceDue - a.balanceDue);

    const totalArrears = b0to30Amount + b31to60Amount + b61to90Amount + b90PlusAmount || outstandingFees;

    const aging = {
      bracket0to30: {
        amount: b0to30Amount,
        count: b0to30Count,
        percentage: totalArrears > 0 ? Math.round((b0to30Amount / totalArrears) * 100) : 0,
      },
      bracket31to60: {
        amount: b31to60Amount,
        count: b31to60Count,
        percentage: totalArrears > 0 ? Math.round((b31to60Amount / totalArrears) * 100) : 0,
      },
      bracket61to90: {
        amount: b61to90Amount,
        count: b61to90Count,
        percentage: totalArrears > 0 ? Math.round((b61to90Amount / totalArrears) * 100) : 0,
      },
      bracket90Plus: {
        amount: b90PlusAmount,
        count: b90PlusCount,
        percentage: totalArrears > 0 ? Math.round((b90PlusAmount / totalArrears) * 100) : 0,
      },
      totalArrears,
    };

    // -------------------------------------------------------------
    // BUDGET VARIANCES
    // -------------------------------------------------------------
    let budgetVariances: FinancialOverviewData["budgetVariances"] = [];

    if (departmentBudgets.length > 0) {
      budgetVariances = departmentBudgets.map((db) => {
        const budget = db.allocatedAmount;
        const actual = db.spentAmount;
        const variance = actual - budget;
        const variancePercent = budget > 0 ? Math.round(((actual - budget) / budget) * 100) : 0;
        const status: "Over Budget" | "On Track" | "Under Budget" =
          actual > budget ? "Over Budget" : actual >= budget * 0.85 ? "On Track" : "Under Budget";
        const utilization = budget > 0 ? Math.min(Math.round((actual / budget) * 100), 100) : 0;

        return {
          id: db.id,
          department: db.departmentName,
          budget,
          actual,
          variance,
          variancePercent,
          status,
          utilization,
        };
      });
    }

    // -------------------------------------------------------------
    // REVENUE STREAMS
    // -------------------------------------------------------------
    const streamMap: Record<string, number> = {};
    for (const inv of invoices) {
      for (const item of inv.items) {
        const cat = item.description || "Tuition & Core Academic";
        streamMap[cat] = (streamMap[cat] || 0) + (item.amount || 0);
      }
    }

    let revenueStreams: FinancialOverviewData["revenueStreams"] = [];
    const streamKeys = Object.keys(streamMap);

    if (streamKeys.length > 0) {
      const streamTotal = Object.values(streamMap).reduce((sum, v) => sum + v, 0);
      revenueStreams = streamKeys
        .map((key) => ({
          category: key,
          amount: streamMap[key],
          percentage: streamTotal > 0 ? Math.round((streamMap[key] / streamTotal) * 100) : 0,
        }))
        .sort((a, b) => b.amount - a.amount);
    }

    // -------------------------------------------------------------
    // RECENT PAYMENTS
    // -------------------------------------------------------------
    const recentPayments: FinancialOverviewData["recentPayments"] = payments.slice(0, 8).map((p) => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      studentName: p.student ? `${p.student.firstName} ${p.student.lastName}` : "Direct Payment",
      amount: p.amount,
      paymentDate: p.paymentDate.toISOString().split("T")[0],
      paymentMethod: p.paymentMethod,
      referenceNumber: p.referenceNumber,
      invoiceNumber: p.invoice?.invoiceNumber || null,
    }));

    // -------------------------------------------------------------
    // MONTHLY TRENDS
    // -------------------------------------------------------------
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthlyMap: Record<string, { revenue: number; collections: number; expenses: number }> = {};

    months.forEach((m) => {
      monthlyMap[m] = { revenue: 0, collections: 0, expenses: 0 };
    });

    for (const inv of invoices) {
      const m = months[new Date(inv.issueDate).getMonth()];
      if (monthlyMap[m]) {
        monthlyMap[m].revenue += inv.totalAmount;
      }
    }

    for (const p of payments) {
      const m = months[new Date(p.paymentDate).getMonth()];
      if (monthlyMap[m]) {
        monthlyMap[m].collections += p.amount;
      }
    }

    for (const po of purchaseOrders) {
      const m = months[new Date(po.issueDate).getMonth()];
      if (monthlyMap[m]) {
        monthlyMap[m].expenses += po.totalAmount;
      }
    }

    const monthlyTrends = months.map((m) => ({
      month: m,
      revenue: monthlyMap[m].revenue,
      collections: monthlyMap[m].collections,
      expenses: monthlyMap[m].expenses,
    }));

    return {
      metrics: {
        totalRevenue,
        totalExpenses,
        netPosition,
        feesCollected,
        outstandingFees,
        collectionRate,
        outstandingRate,
        totalInvoiced,
        invoiceCount: invoices.length,
        paidInvoiceCount,
        unpaidInvoiceCount,
      },
      aging,
      budgetVariances,
      revenueStreams,
      overdueAccounts,
      recentPayments,
      monthlyTrends,
    };
  } catch (error) {
    console.error("Error fetching financial overview data:", error);
    throw error;
  }
}
