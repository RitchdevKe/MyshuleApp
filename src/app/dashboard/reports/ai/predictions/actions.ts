"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

/**
 * Simple real indicators (not a statistical forecast): outstanding fees on open invoices and
 * students whose current report-card average is below 50, for the signed-in school only.
 */
export async function getPredictions() {
  const tenantId = await requireTenantId();
  const open = await prisma.invoice.aggregate({
    where: { tenantId, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
    _sum: { balanceDue: true, totalAmount: true, amountPaid: true },
  });
  const projectedRevenue = open._sum.balanceDue ?? 0;
  const totalOpen = open._sum.totalAmount ?? 0;
  // Share of open invoices already collected (a real ratio, not a growth forecast).
  const revenueGrowthPercent = totalOpen > 0 ? ((open._sum.amountPaid ?? 0) / totalOpen) * 100 : 0;

  const reportCards = await prisma.reportCard.findMany({
    where: { tenantId, averageScore: { lt: 50 } },
    include: { student: true, exam: true },
  });
  const atRiskStudents = reportCards.map((rc) => ({
    studentId: rc.studentId,
    name: `${rc.student.firstName} ${rc.student.lastName}`,
    admissionNumber: rc.student.admissionNumber,
    averageScore: rc.averageScore,
    examName: rc.exam.name,
    overallGrade: rc.overallGrade,
  }));

  return { projectedRevenue, revenueGrowthPercent, atRiskStudentsCount: atRiskStudents.length, atRiskStudents };
}
