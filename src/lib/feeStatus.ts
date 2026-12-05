import prisma from "@/lib/prisma";

/**
 * Fee position per student, grouped by fee type (tuition, transport, motivation...).
 *
 * Fee types come from invoice item descriptions. Payments are recorded per invoice,
 * not per item, so an invoice's payments are shared across its items in proportion to
 * their amounts. Invoices with no items count as "School Fees". Balances from terms
 * before the current one are reported as "Arrears".
 */

export const FEE_TYPES = ["Tuition", "Transport", "Motivation", "Meals", "Boarding", "Activities", "School Fees", "Other", "Arrears"] as const;
export type FeeType = (typeof FEE_TYPES)[number];

const RULES: [FeeType, RegExp][] = [
  ["Transport", /transport|bus|van/i],
  ["Motivation", /motivation|incentive/i],
  ["Meals", /lunch|meal|feeding|catering|food|tea/i],
  ["Boarding", /boarding|hostel|accommodation/i],
  ["Activities", /activit|trip|tour|club|sport|games|music/i],
  ["Tuition", /tuition|school fee|academic/i],
];

export function feeTypeOf(description: string): FeeType {
  for (const [type, re] of RULES) if (re.test(description)) return type;
  return "Other";
}

export type FeeLine = { type: FeeType; billed: number; paid: number; balance: number };
export type StudentFeeStatus = {
  billed: number;
  paid: number;
  balance: number;
  status: "CLEARED" | "PARTIAL" | "UNPAID" | "NOT_BILLED";
  lines: FeeLine[];
};

const round = (n: number) => Math.round(n * 100) / 100;

export function emptyFeeStatus(): StudentFeeStatus {
  return { billed: 0, paid: 0, balance: 0, status: "NOT_BILLED", lines: [] };
}

/** Current term = the active term, else the term whose dates include `on`, else the latest. */
export async function resolveTerm(tenantId: string, on = new Date()) {
  return (
    (await prisma.academicTerm.findFirst({ where: { tenantId, isActiveTerm: true } })) ||
    (await prisma.academicTerm.findFirst({ where: { tenantId, startDate: { lte: on }, endDate: { gte: on } } })) ||
    (await prisma.academicTerm.findFirst({ where: { tenantId }, orderBy: { startDate: "desc" } }))
  );
}

export async function getFeeStatusForStudents(tenantId: string, studentIds: string[], termId: string | null) {
  const out = new Map<string, StudentFeeStatus>();
  studentIds.forEach(id => out.set(id, emptyFeeStatus()));
  if (!studentIds.length) return out;

  const invoices = await prisma.invoice.findMany({
    where: { tenantId, studentId: { in: studentIds }, status: { notIn: ["DRAFT", "CANCELLED"] } },
    select: {
      studentId: true, academicTermId: true, totalAmount: true, amountPaid: true, balanceDue: true,
      academicTerm: { select: { startDate: true } },
      items: { select: { description: true, amount: true } },
    },
  });
  const currentStart = termId
    ? (await prisma.academicTerm.findUnique({ where: { id: termId }, select: { startDate: true } }))?.startDate
    : null;

  const acc = new Map<string, Map<FeeType, FeeLine>>();
  const add = (studentId: string, type: FeeType, billed: number, paid: number) => {
    if (!acc.has(studentId)) acc.set(studentId, new Map());
    const m = acc.get(studentId)!;
    const line = m.get(type) || { type, billed: 0, paid: 0, balance: 0 };
    line.billed += billed;
    line.paid += paid;
    line.balance += billed - paid;
    m.set(type, line);
  };

  for (const inv of invoices) {
    const isCurrent = !termId || inv.academicTermId === termId;
    if (!isCurrent) {
      // Only unpaid balances from earlier terms matter, and later terms are ignored.
      const earlier = currentStart && inv.academicTerm.startDate < currentStart;
      if (earlier && inv.balanceDue > 0) add(inv.studentId, "Arrears", inv.balanceDue, 0);
      continue;
    }
    const total = inv.totalAmount;
    const itemsTotal = inv.items.reduce((s, i) => s + i.amount, 0);
    if (!inv.items.length || itemsTotal <= 0) {
      add(inv.studentId, "School Fees", total, Math.min(inv.amountPaid, total));
      continue;
    }
    // Items are listed before any discount; scale them to the invoice total.
    const scale = total / itemsTotal;
    const paidShare = total > 0 ? Math.min(inv.amountPaid, total) / total : 0;
    for (const item of inv.items) {
      const billed = item.amount * scale;
      add(inv.studentId, feeTypeOf(item.description), billed, billed * paidShare);
    }
  }

  for (const [studentId, m] of acc) {
    const lines = [...m.values()]
      .map(l => ({ ...l, billed: round(l.billed), paid: round(l.paid), balance: round(l.balance) }))
      .sort((a, b) => FEE_TYPES.indexOf(a.type) - FEE_TYPES.indexOf(b.type));
    const billed = round(lines.reduce((s, l) => s + l.billed, 0));
    const paid = round(lines.reduce((s, l) => s + l.paid, 0));
    const balance = round(lines.reduce((s, l) => s + l.balance, 0));
    out.set(studentId, {
      billed, paid, balance, lines,
      status: billed <= 0 ? "NOT_BILLED" : balance <= 0.5 ? "CLEARED" : paid > 0 ? "PARTIAL" : "UNPAID",
    });
  }
  return out;
}
