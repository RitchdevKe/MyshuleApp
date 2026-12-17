"use server";

import { getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function getAnalyticsData(yearId?: string, termId?: string) {
  const session = await getSession();
  if (!session?.tenantId) {
    throw new Error("Unauthorized");
  }
  const tenantId = session.tenantId;

  // Fetch filter options
  const academicYears = await prisma.academicYear.findMany({
    where: { tenantId },
    orderBy: { startDate: 'desc' },
  });

  let activeYearId = yearId === "all" ? undefined : yearId;
  if (!activeYearId && yearId !== "all") {
    const activeYear = academicYears.find(y => y.isActiveYear) || academicYears[0];
    activeYearId = activeYear?.id;
  }

  const terms = activeYearId ? await prisma.academicTerm.findMany({
    where: { tenantId: tenantId, academicYearId: activeYearId },
    orderBy: { startDate: 'asc' },
  }) : [];

  // termId "all" = every term of the selected year.
  let activeTermId = termId === "all" ? undefined : termId;
  if (!activeTermId && termId !== "all" && terms.length > 0) {
    const activeTerm = terms.find(t => t.isActiveTerm) || terms[0];
    activeTermId = activeTerm?.id;
  }

  // KPIs
  
  // Total Revenue (Payments for the active term if invoice is linked, or just generally in timeframe)
  // For simplicity, we can get Invoices for the active term, and their payments.
  // Revenue = amount paid on this period's invoices (same basis as Finance: CANCELLED/DRAFT excluded).
  const termIds = activeTermId ? [activeTermId] : terms.map(t => t.id);
  const invWhere = { tenantId, status: { notIn: ["CANCELLED", "DRAFT"] as ("CANCELLED" | "DRAFT")[] }, ...(activeYearId ? { academicTermId: { in: termIds } } : {}) };
  const revAgg = await prisma.invoice.aggregate({ where: invWhere, _sum: { amountPaid: true, totalAmount: true, balanceDue: true } });
  const revenue = revAgg._sum.amountPaid || 0;
  const billed = revAgg._sum.totalAmount || 0;
  const outstanding = revAgg._sum.balanceDue || 0;

  // Population
  const students = await prisma.student.findMany({
    where: { tenantId: tenantId, status: 'ACTIVE' },
    select: { gender: true }
  });
  const population = students.length;
  
  const boys = students.filter(s => s.gender === 'MALE').length;
  const girls = students.filter(s => s.gender === 'FEMALE').length;

  const popData = [
    { name: 'Boys', value: boys, color: '#0ea5e9' },
    { name: 'Girls', value: girls, color: '#ec4899' },
  ];

  // Mean Score
  let examResults = [];
  if (activeYearId) {
    examResults = await prisma.examResult.findMany({
      where: { 
        tenantId: tenantId,
        exam: { academicTermId: { in: termIds } }
      },
      include: { subject: true }
    });
  } else {
    examResults = await prisma.examResult.findMany({
      where: { tenantId: tenantId },
      include: { subject: true }
    });
  }
  
  const validScores = examResults.filter(er => er.numericScore != null);
  const totalScore = validScores.reduce((acc, curr) => acc + (curr.numericScore || 0), 0);
  const meanScoreNum = validScores.length > 0 ? (totalScore / validScores.length).toFixed(1) : "0.0";
  // Convert score to Grade roughly (A: >80, B: >60, etc.)
  let meanGrade = 'N/A';
  const msn = parseFloat(meanScoreNum);
  if (msn >= 80) meanGrade = 'A';
  else if (msn >= 70) meanGrade = 'B+';
  else if (msn >= 60) meanGrade = 'B';
  else if (msn >= 50) meanGrade = 'C+';
  else if (msn >= 40) meanGrade = 'C';
  else if (msn > 0) meanGrade = 'D';

  const meanScoreLabel = `${meanGrade} (${meanScoreNum})`;

  // Academic Bar Chart Data (Top Subjects)
  const subjectScores: Record<string, { total: number, count: number }> = {};
  validScores.forEach(er => {
    const sName = er.subject.name;
    if (!subjectScores[sName]) subjectScores[sName] = { total: 0, count: 0 };
    subjectScores[sName].total += (er.numericScore || 0);
    subjectScores[sName].count += 1;
  });
  
  const perfData = Object.keys(subjectScores).map(sub => ({
    subject: sub.substring(0, 3), // short name
    score: Math.round(subjectScores[sub].total / subjectScores[sub].count)
  })).sort((a, b) => b.score - a.score).slice(0, 5);

  // Avg Attendance
  let attendanceRecords = [];
  if (activeYearId) {
    attendanceRecords = await prisma.attendanceRecord.findMany({
      where: {
        register: {
          academicTermId: { in: termIds },
          tenantId: tenantId
        }
      }
    });
  } else {
    attendanceRecords = await prisma.attendanceRecord.findMany({
      where: {
        register: { tenantId: tenantId }
      }
    });
  }
  
  const totalAtt = attendanceRecords.length;
  const presentAtt = attendanceRecords.filter(a => a.status === 'PRESENT' || a.status === 'LATE' || a.status === 'EXCUSED').length;
  const avgAttendance = totalAtt > 0 ? ((presentAtt / totalAtt) * 100).toFixed(1) + '%' : 'N/A';

  const latestRegisters = await prisma.attendanceRegister.findMany({
    where: { tenantId: tenantId, ...(activeYearId ? { academicTermId: { in: termIds } } : {}) },
    orderBy: { date: 'desc' },
    take: 25,
    include: { records: true, stream: { select: { name: true } } }
  });

  // One cell per recently marked register: share of the class absent that day.
  const heatmapData = latestRegisters.map(reg => {
    const total = reg.records.length;
    const absent = reg.records.filter(r => r.status === 'ABSENT').length;
    return {
      label: `${reg.stream?.name ?? 'Register'} · ${reg.date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}`,
      absent,
      total,
      rate: total > 0 ? absent / total : 0,
    };
  });

  // Finance Line Chart (fee collection vs expected over months)
  // Let's get invoices grouped by month of issueDate.
  const invoices = await prisma.invoice.findMany({
    where: invWhere,
    select: { issueDate: true, totalAmount: true, amountPaid: true }
  });

  const monthMap: Record<string, { expected: number, collected: number }> = {};
  invoices.forEach(inv => {
    const m = new Date(inv.issueDate).toLocaleString('default', { month: 'short' });
    if (!monthMap[m]) monthMap[m] = { expected: 0, collected: 0 };
    monthMap[m].expected += inv.totalAmount;
    monthMap[m].collected += inv.amountPaid || 0;
  });

  const feeData = Object.keys(monthMap).map(m => ({
    month: m,
    expected: monthMap[m].expected,
    collected: monthMap[m].collected
  }));

  return {
    academicYears,
    terms,
    activeYearId,
    activeTermId,
    revenue,
    billed,
    outstanding,
    heatmapData,
    population,
    popData,
    meanScoreLabel,
    perfData,
    avgAttendance,
    feeData
  };
}
