import { cashLedgerAccounts, ledgerLines } from "./ledger-read";

export type CashMovement = { entryId: string; entryNumber: string; date: Date; description: string; sourceType: string | null; net: number };

/**
 * Net cash movement per POSTED journal entry across all cash/bank/mobile/petty accounts in a period.
 * Moves between two cash accounts (bank transfer, petty cash top-up) net to zero and are reported as internal.
 */
export async function cashMovements(tenantId: string, from: Date, to: Date) {
  const accounts = await cashLedgerAccounts(tenantId);
  const lines = await ledgerLines(tenantId, accounts.map((a) => a.id), from, to);
  const byEntry = new Map<string, CashMovement>();
  const byAccount = new Map<string, { inflow: number; outflow: number }>();
  for (const l of lines) {
    const e = l.journalEntry;
    const m = byEntry.get(e.id) ?? { entryId: e.id, entryNumber: e.entryNumber, date: e.entryDate, description: e.description, sourceType: e.sourceType, net: 0 };
    m.net += l.debit - l.credit;
    byEntry.set(e.id, m);
    const a = byAccount.get(l.chartOfAccountId) ?? { inflow: 0, outflow: 0 };
    a.inflow += l.debit;
    a.outflow += l.credit;
    byAccount.set(l.chartOfAccountId, a);
  }
  const movements = Array.from(byEntry.values()).map((m) => ({ ...m, net: Math.round(m.net * 100) / 100 }));
  const external = movements.filter((m) => m.net !== 0);
  return {
    accounts,
    movements: external,
    internalCount: movements.length - external.length,
    inflow: external.filter((m) => m.net > 0).reduce((s, m) => s + m.net, 0),
    outflow: external.filter((m) => m.net < 0).reduce((s, m) => s - m.net, 0),
    byAccount,
  };
}

/** Resolves ?period=month|quarter|year|custom&from=&to= into a date range. */
export function periodRange(period: string | undefined, fromS?: string, toS?: string) {
  const now = new Date();
  const end = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  if (period === "custom" && fromS && toS && !isNaN(Date.parse(fromS)) && !isNaN(Date.parse(toS))) return { from: new Date(`${fromS}T00:00:00`), to: end(new Date(`${toS}T00:00:00`)), label: `${fromS} to ${toS}` };
  if (period === "quarter") { const q = Math.floor(now.getMonth() / 3) * 3; return { from: new Date(now.getFullYear(), q, 1), to: end(now), label: "This quarter" }; }
  if (period === "year") return { from: new Date(now.getFullYear(), 0, 1), to: end(now), label: `Year ${now.getFullYear()} to date` };
  return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: end(now), label: "This month" };
}
