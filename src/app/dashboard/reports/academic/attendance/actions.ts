"use server";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { registerWhere, studentWhere, type AcademicFilter } from "../_lib/scope";
import { studentClassMap } from "../_lib/classmap";

const isPresent = (s: string) => s === "PRESENT" || s === "LATE";

export async function getAttendanceReportData(f: AcademicFilter = {}) {
  const tenantId = await requireTenantId();
  const [records, classMap] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: { register: registerWhere(tenantId, f), student: studentWhere(tenantId, f, false) },
      select: {
        status: true, studentId: true,
        student: { select: { firstName: true, lastName: true, admissionNumber: true } },
        register: { select: { date: true } },
      },
    }),
    studentClassMap(tenantId, f),
  ]);

  // Today (Africa/Nairobi calendar day)
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  const today = day(new Date());
  const todayRecs = records.filter(r => day(r.register.date) === today);
  const todayRate = todayRecs.length ? (todayRecs.filter(r => isPresent(r.status)).length / todayRecs.length) * 100 : null;

  const overallPresent = records.filter(r => isPresent(r.status)).length;
  const overallRate = records.length ? (overallPresent / records.length) * 100 : null;

  const byClass: Record<string, { total: number; present: number }> = {};
  const byStudent: Record<string, { name: string; admNo: string; className: string; total: number; present: number }> = {};
  for (const r of records) {
    const className = classMap.get(r.studentId)?.className ?? "Unassigned";
    (byClass[className] ??= { total: 0, present: 0 }).total++;
    const s = (byStudent[r.studentId] ??= {
      name: `${r.student.firstName} ${r.student.lastName}`, admNo: r.student.admissionNumber, className, total: 0, present: 0,
    });
    s.total++;
    if (isPresent(r.status)) { byClass[className].present++; s.present++; }
  }

  const gradeRates = Object.entries(byClass)
    .map(([grade, s]) => ({ grade, records: s.total, rate: ((s.present / s.total) * 100).toFixed(1) }))
    .sort((a, b) => a.grade.localeCompare(b.grade));

  const chronic = Object.values(byStudent)
    .map(s => ({ ...s, rate: (s.present / s.total) * 100 }))
    .filter(s => s.rate < 80)
    .sort((a, b) => a.rate - b.rate)
    .map(s => ({ ...s, rate: s.rate.toFixed(1) }));

  return {
    todayRate: todayRate == null ? null : todayRate.toFixed(1),
    overallRate: overallRate == null ? null : overallRate.toFixed(1),
    recordCount: records.length,
    studentCount: Object.keys(byStudent).length,
    gradeRates,
    chronic,
    chronicCount: chronic.length,
  };
}
