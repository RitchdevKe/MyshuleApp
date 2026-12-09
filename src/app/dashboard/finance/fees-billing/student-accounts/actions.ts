"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function fetchStudentAccounts(filters?: { search?: string; classId?: string; arrearsOnly?: boolean }) {
  const tenantId = await requireTenantId();
  const { search, classId, arrearsOnly } = filters || {};
  const words = String(search ?? "").trim().split(/\s+/).filter(Boolean);

  const students = await prisma.student.findMany({
    where: {
      tenantId,
      ...(words.length
        ? {
            AND: words.map((w) => ({
              OR: [
                { firstName: { contains: w, mode: "insensitive" as const } },
                { lastName: { contains: w, mode: "insensitive" as const } },
                { admissionNumber: { contains: w, mode: "insensitive" as const } },
              ],
            })),
          }
        : {}),
      ...(classId ? { enrollments: { some: { classId, tenantId } } } : {}),
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      admissionNumber: true,
      enrollments: {
        select: { classId: true, class: { select: { name: true } }, stream: { select: { name: true } } },
        orderBy: { academicYear: { startDate: "desc" } },
        take: 1,
      },
      invoices: {
        where: { status: { not: "CANCELLED" } },
        select: { totalAmount: true, amountPaid: true, balanceDue: true },
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

  const rows = students.map((s) => {
    const charges = r2(s.invoices.reduce((t, i) => t + i.totalAmount, 0));
    const paid = r2(s.invoices.reduce((t, i) => t + i.amountPaid, 0));
    const bal = r2(s.invoices.reduce((t, i) => t + i.balanceDue, 0));
    const status = s.invoices.length === 0 ? "Not billed" : bal < 0 ? "Overpaid" : bal === 0 ? "Cleared" : paid > 0 ? "Partial" : "Arrears";
    const e = s.enrollments[0];
    return {
      id: s.id,
      name: `${s.firstName} ${s.lastName}`,
      adm: s.admissionNumber,
      class: e ? `${e.class.name}${e.stream?.name ? ` - ${e.stream.name}` : ""}` : "Unassigned",
      classId: e?.classId,
      invoices: s.invoices.length,
      charges,
      paid,
      bal,
      status,
    };
  });
  return arrearsOnly ? rows.filter((s) => s.bal > 0) : rows;
}

export async function fetchClasses() {
  const tenantId = await requireTenantId();
  return prisma.class.findMany({ where: { tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}
