"use server";

import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";

const round2 = (n: number) => Math.round(n * 100) / 100;
export type Bucket = "current" | "d30" | "d60" | "d90";

/** Days past due -> ageing bucket (not yet due counts as 0-30). */
function bucketFor(days: number): Bucket {
  if (days <= 30) return "current";
  if (days <= 60) return "d30";
  if (days <= 90) return "d60";
  return "d90";
}

/**
 * Real debtor list from open invoices (UNPAID / PARTIALLY_PAID with a balance), aged by due date:
 * 0-30, 31-60, 61-90 and 90+ days past due. Totals add up to the sum of invoice balances.
 */
export async function getDebtors() {
  const actor = await getActor();
  const invoices = await prisma.invoice.findMany({
    where: { tenantId: actor.tenantId, status: { in: ["UNPAID", "PARTIALLY_PAID"] }, balanceDue: { gt: 0 } },
    select: {
      balanceDue: true, dueDate: true, invoiceNumber: true,
      student: {
        select: {
          id: true, firstName: true, lastName: true, admissionNumber: true,
          enrollments: { take: 1, orderBy: { academicYear: { startDate: "desc" } }, select: { class: { select: { name: true } } } },
          parents: { take: 1, orderBy: { isFinancialSponsor: "desc" }, select: { parent: { select: { firstName: true, lastName: true, phonePrimary: true } } } },
        },
      },
    },
  });
  const now = Date.now();
  const totals = { total: 0, current: 0, d30: 0, d60: 0, d90: 0, invoices: invoices.length };
  const map = new Map<string, {
    studentId: string; name: string; admissionNumber: string; className: string; parent: string; phone: string;
    total: number; current: number; d30: number; d60: number; d90: number; invoices: number; oldestDays: number;
  }>();
  for (const inv of invoices) {
    const days = Math.max(0, Math.floor((now - inv.dueDate.getTime()) / 86400000));
    const b = bucketFor(days);
    const s = inv.student;
    let row = map.get(s.id);
    if (!row) {
      const p = s.parents?.[0]?.parent;
      row = {
        studentId: s.id, name: `${s.firstName} ${s.lastName}`, admissionNumber: s.admissionNumber,
        className: s.enrollments?.[0]?.class?.name ?? "", parent: p ? `${p.firstName} ${p.lastName}` : "", phone: p?.phonePrimary ?? "",
        total: 0, current: 0, d30: 0, d60: 0, d90: 0, invoices: 0, oldestDays: 0,
      };
      map.set(s.id, row);
    }
    row.total += inv.balanceDue;
    row[b] += inv.balanceDue;
    row.invoices += 1;
    row.oldestDays = Math.max(row.oldestDays, days);
    totals.total += inv.balanceDue;
    totals[b] += inv.balanceDue;
  }
  const debtors = Array.from(map.values())
    .map((r) => ({ ...r, total: round2(r.total), current: round2(r.current), d30: round2(r.d30), d60: round2(r.d60), d90: round2(r.d90) }))
    .sort((a, b) => b.d90 - a.d90 || b.total - a.total);
  return {
    totals: { ...totals, total: round2(totals.total), current: round2(totals.current), d30: round2(totals.d30), d60: round2(totals.d60), d90: round2(totals.d90) },
    debtors,
  };
}
