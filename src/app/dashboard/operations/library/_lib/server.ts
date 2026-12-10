import prisma from "@/lib/prisma";

export const text = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
export const errMsg = (e: unknown, fallback = "Could not save. Please try again.") => {
  console.error("library action failed:", e);
  return fallback;
};

/** Circulation statuses that keep a copy off the shelf. */
export const ON_LOAN = ["ISSUED", "OVERDUE"];

/** Copies of each book currently on loan, for the given tenant. */
export async function loanCounts(tenantId: string, bookIds?: string[]) {
  const rows = await prisma.libraryCirculation.groupBy({
    by: ["bookId"],
    where: { tenantId, status: { in: ON_LOAN }, ...(bookIds ? { bookId: { in: bookIds } } : {}) },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.bookId, r._count._all]));
}

/** ISSUED loans past their due date are shown as OVERDUE. */
export function effectiveStatus(status: string, dueDate: Date, returnDate: Date | null) {
  if (!returnDate && (status === "ISSUED" || status === "OVERDUE") && dueDate.getTime() < Date.now()) return "OVERDUE";
  return status;
}
