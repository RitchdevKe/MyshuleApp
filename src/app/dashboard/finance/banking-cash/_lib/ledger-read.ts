import prisma from "@/lib/prisma";

/**
 * Read-only ledger helpers for Banking & Cash, Budget Planning and the Finance Overview (server-only).
 * Every figure comes from POSTED journal lines, so it matches the general ledger.
 */

/** System accounts that hold money. Bank accounts with their own GL sub-account are added on top. */
export const CASH_SYSTEM_KEYS = ["CASH", "PETTY_CASH", "BANK", "MOBILE_MONEY"] as const;

export type CashAccount = { id: string; accountCode: string; accountName: string; systemKey: string | null; bankAccountId: string | null };

/** Every ledger account that holds cash: the system cash/bank/mobile/petty accounts plus each bank account's linked account. */
export async function cashLedgerAccounts(tenantId: string): Promise<CashAccount[]> {
  const banks = await prisma.bankAccount.findMany({ where: { tenantId, chartOfAccountId: { not: null } }, select: { id: true, chartOfAccountId: true } });
  const bankByCoa = new Map(banks.map((b) => [b.chartOfAccountId as string, b.id]));
  const rows = await prisma.chartOfAccount.findMany({
    where: { tenantId, OR: [{ systemKey: { in: [...CASH_SYSTEM_KEYS] } }, { id: { in: Array.from(bankByCoa.keys()) } }] },
    select: { id: true, accountCode: true, accountName: true, systemKey: true },
    orderBy: { accountCode: "asc" },
  });
  return rows.map((r) => ({ ...r, bankAccountId: bankByCoa.get(r.id) ?? null }));
}

/** Balance (debits minus credits) of each account from POSTED journal lines, optionally up to a date. */
export async function ledgerBalances(tenantId: string, accountIds: string[], to?: Date) {
  const out = new Map<string, { debit: number; credit: number; balance: number }>();
  accountIds.forEach((id) => out.set(id, { debit: 0, credit: 0, balance: 0 }));
  if (!accountIds.length) return out;
  const groups = await prisma.journalLine.groupBy({
    by: ["chartOfAccountId"],
    where: {
      chartOfAccountId: { in: accountIds },
      journalEntry: { tenantId, status: "POSTED", ...(to ? { entryDate: { lte: to } } : {}) },
    },
    _sum: { debit: true, credit: true },
  });
  for (const g of groups) {
    const debit = g._sum.debit ?? 0;
    const credit = g._sum.credit ?? 0;
    out.set(g.chartOfAccountId, { debit, credit, balance: Math.round((debit - credit) * 100) / 100 });
  }
  return out;
}

/** Posted lines on the given accounts in a date range, newest first, with their entry. */
export async function ledgerLines(tenantId: string, accountIds: string[], from?: Date, to?: Date, take?: number) {
  if (!accountIds.length) return [];
  return prisma.journalLine.findMany({
    where: {
      chartOfAccountId: { in: accountIds },
      journalEntry: { tenantId, status: "POSTED", entryDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } },
    },
    select: {
      id: true,
      debit: true,
      credit: true,
      chartOfAccountId: true,
      journalEntry: { select: { id: true, entryNumber: true, entryDate: true, description: true, sourceType: true } },
    },
    orderBy: { journalEntry: { entryDate: "desc" } },
    ...(take ? { take } : {}),
  });
}

/** Total posted expenses (debits minus credits on EXPENSE accounts) between two dates. */
export async function postedExpenses(tenantId: string, from: Date, to: Date) {
  const agg = await prisma.journalLine.aggregate({
    where: { account: { accountType: "EXPENSE" }, journalEntry: { tenantId, status: "POSTED", entryDate: { gte: from, lte: to } } },
    _sum: { debit: true, credit: true },
  });
  return Math.round(((agg._sum.debit ?? 0) - (agg._sum.credit ?? 0)) * 100) / 100;
}

export const money = (n: number) => `KSh ${Math.round(n).toLocaleString("en-KE")}`;
