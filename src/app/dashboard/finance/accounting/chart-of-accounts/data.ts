import prisma from "@/lib/prisma";
import { accountBalances } from "@/lib/ledger";
import { userNames } from "@/lib/ownership";

export const ACCOUNT_GROUPS = [
  { type: "ASSET", label: "Assets" },
  { type: "LIABILITY", label: "Liabilities" },
  { type: "EQUITY", label: "Equity" },
  { type: "REVENUE", label: "Revenue" },
  { type: "EXPENSE", label: "Expenses" },
] as const;

export type CoaRow = {
  id: string;
  code: string;
  name: string;
  type: string;
  description: string | null;
  systemKey: string | null;
  isActive: boolean;
  balance: number;
  lineCount: number;
  addedBy: string | null;
};

export type CoaGroup = { type: string; rawType: string; balance: number; accounts: CoaRow[] };

/** Chart of accounts grouped by type, with balances from POSTED journal lines only. */
export async function getChartOfAccounts(tenantId: string): Promise<CoaGroup[]> {
  const [balances, meta] = await Promise.all([
    accountBalances(prisma, tenantId),
    prisma.chartOfAccount.findMany({
      where: { tenantId },
      select: { id: true, description: true, createdById: true, _count: { select: { journalLines: true } } },
    }),
  ]);
  const metaById = new Map(meta.map((m) => [m.id, m]));
  const names = await userNames(tenantId, meta.map((m) => m.createdById));

  return ACCOUNT_GROUPS.map((g) => {
    const accounts: CoaRow[] = balances
      .filter((b) => b.accountType === g.type)
      .map((b) => {
        const m = metaById.get(b.id);
        return {
          id: b.id,
          code: b.accountCode,
          name: b.accountName,
          type: b.accountType,
          description: m?.description ?? null,
          systemKey: b.systemKey,
          isActive: b.isActive,
          balance: b.balance,
          lineCount: m?._count.journalLines ?? 0,
          addedBy: m?.createdById ? names.get(m.createdById) ?? null : b.systemKey ? "System" : null,
        };
      });
    return { type: g.label, rawType: g.type, balance: Math.round(accounts.reduce((s, a) => s + a.balance, 0) * 100) / 100, accounts };
  });
}
