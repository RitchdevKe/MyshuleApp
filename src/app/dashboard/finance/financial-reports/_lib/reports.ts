import prisma from "@/lib/prisma";
import { accountBalances, cashAccountIds, trialBalance } from "@/lib/ledger";

/** Server-only report builders. Every figure comes from POSTED journal lines. */

export type Period = { from: string; to: string; yearId: string | null; label: string };
export type YearOption = { id: string; name: string; from: string; to: string; isClosed: boolean };

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const isYmd = (s?: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const startOf = (s: string) => new Date(`${s}T00:00:00`);
export const endOf = (s: string) => new Date(`${s}T23:59:59.999`);
export const r2 = (n: number) => Math.round(n * 100) / 100;

export async function yearOptions(tenantId: string): Promise<YearOption[]> {
  const ys = await prisma.financialYear.findMany({ where: { tenantId }, orderBy: { startDate: "desc" } });
  return ys.map((y) => ({ id: y.id, name: y.name, from: ymd(y.startDate), to: ymd(y.endDate), isClosed: y.isClosed }));
}

/** Resolves ?yearId= or ?from=&to= into a period; defaults to the financial year covering today, else this calendar year to date. */
export function resolvePeriod(years: YearOption[], sp: { yearId?: string; from?: string; to?: string }): Period {
  if (isYmd(sp.from) && isYmd(sp.to) && sp.from! <= sp.to!) return { from: sp.from!, to: sp.to!, yearId: null, label: `${sp.from} to ${sp.to}` };
  const chosen = sp.yearId ? years.find((y) => y.id === sp.yearId) : undefined;
  const today = ymd(new Date());
  const y = chosen ?? years.find((x) => x.from <= today && x.to >= today) ?? years[0];
  if (y) return { from: y.from, to: y.to, yearId: y.id, label: y.name };
  const now = new Date();
  return { from: `${now.getFullYear()}-01-01`, to: today, yearId: null, label: `${now.getFullYear()} to date` };
}

export async function incomeStatement(tenantId: string, p: { from: string; to: string }) {
  const bal = await accountBalances(prisma, tenantId, { from: startOf(p.from), to: endOf(p.to) });
  const income = bal.filter((b) => b.accountType === "REVENUE" && (b.debit || b.credit)).map((b) => ({ code: b.accountCode, name: b.accountName, amount: b.balance }));
  const expenses = bal.filter((b) => b.accountType === "EXPENSE" && (b.debit || b.credit)).map((b) => ({ code: b.accountCode, name: b.accountName, amount: b.balance }));
  const totalIncome = r2(income.reduce((s, x) => s + x.amount, 0));
  const totalExpenses = r2(expenses.reduce((s, x) => s + x.amount, 0));
  return { income, expenses, totalIncome, totalExpenses, surplus: r2(totalIncome - totalExpenses) };
}

/** Balance sheet as at `asOf`. Revenue/expense are not closed into equity, so they appear as prior-years and current-year surplus. */
export async function balanceSheet(tenantId: string, asOf: string, yearStart: string) {
  const [cum, prior] = await Promise.all([
    accountBalances(prisma, tenantId, { to: endOf(asOf) }),
    accountBalances(prisma, tenantId, { to: new Date(startOf(yearStart).getTime() - 1) }),
  ]);
  const pick = (t: string) => cum.filter((b) => b.accountType === t && (b.debit || b.credit)).map((b) => ({ code: b.accountCode, name: b.accountName, amount: b.balance }));
  const surplus = (rows: typeof cum) => rows.reduce((s, b) => s + (b.accountType === "REVENUE" ? b.balance : b.accountType === "EXPENSE" ? -b.balance : 0), 0);
  const assets = pick("ASSET"), liabilities = pick("LIABILITY"), equity = pick("EQUITY");
  const priorSurplus = r2(surplus(prior));
  const currentSurplus = r2(surplus(cum) - priorSurplus);
  const totalAssets = r2(assets.reduce((s, x) => s + x.amount, 0));
  const totalLiabilities = r2(liabilities.reduce((s, x) => s + x.amount, 0));
  const totalEquityAccounts = r2(equity.reduce((s, x) => s + x.amount, 0));
  const totalEquity = r2(totalEquityAccounts + priorSurplus + currentSurplus);
  return {
    assets, liabilities, equity, priorSurplus, currentSurplus, totalAssets, totalLiabilities, totalEquity,
    difference: r2(totalAssets - totalLiabilities - totalEquity),
  };
}

/** Direct-method cash flow: every posted entry that touches a cash/bank account, classified by the other side of the entry. */
export async function cashFlow(tenantId: string, p: { from: string; to: string }) {
  const cashIds = await cashAccountIds(prisma, tenantId);
  const cashSet = new Set(cashIds);
  const zero = { opening: 0, closing: 0, ledgerClosing: 0, operating: [] as { name: string; amount: number }[], investing: [] as { name: string; amount: number }[], financing: [] as { name: string; amount: number }[], netOperating: 0, netInvesting: 0, netFinancing: 0, netChange: 0, hasCashAccounts: false };
  if (!cashIds.length) return zero;
  const [before, atEnd, entries] = await Promise.all([
    prisma.journalLine.aggregate({ where: { chartOfAccountId: { in: cashIds }, journalEntry: { tenantId, status: "POSTED", entryDate: { lt: startOf(p.from) } } }, _sum: { debit: true, credit: true } }),
    prisma.journalLine.aggregate({ where: { chartOfAccountId: { in: cashIds }, journalEntry: { tenantId, status: "POSTED", entryDate: { lte: endOf(p.to) } } }, _sum: { debit: true, credit: true } }),
    prisma.journalEntry.findMany({
      where: { tenantId, status: "POSTED", entryDate: { gte: startOf(p.from), lte: endOf(p.to) }, lines: { some: { chartOfAccountId: { in: cashIds } } } },
      select: { sourceType: true, lines: { select: { chartOfAccountId: true, debit: true, credit: true, account: { select: { accountType: true, systemKey: true, accountName: true } } } } },
    }),
  ]);
  const buckets = { operating: new Map<string, number>(), investing: new Map<string, number>(), financing: new Map<string, number>() };
  const add = (b: keyof typeof buckets, name: string, v: number) => buckets[b].set(name, (buckets[b].get(name) ?? 0) + v);
  for (const e of entries) {
    const net = e.lines.filter((l) => cashSet.has(l.chartOfAccountId)).reduce((s, l) => s + l.debit - l.credit, 0);
    if (Math.abs(net) < 0.005) continue; // transfers between cash accounts
    const other = e.lines.filter((l) => !cashSet.has(l.chartOfAccountId));
    // Weight the cash movement by each counter-line so mixed entries split correctly.
    const otherTotal = other.reduce((s, l) => s + Math.abs(l.debit - l.credit), 0) || 1;
    for (const l of other.length ? other : [null]) {
      const share = l ? (net * Math.abs(l.debit - l.credit)) / otherTotal : net;
      const t = l?.account.accountType, k = l?.account.systemKey;
      if (!l) add("operating", "Other receipts and payments", share);
      else if (k === "FEES_RECEIVABLE" || k === "FEES_IN_ADVANCE") add("operating", e.sourceType === "REFUND" ? "Fee refunds paid" : share >= 0 ? "Fees received" : "Fee refunds paid", share);
      else if (t === "REVENUE") add("operating", `Other income: ${l.account.accountName}`, share);
      else if (t === "EXPENSE") add("operating", `Expenses paid: ${l.account.accountName}`, share);
      else if (k === "ACCOUNTS_PAYABLE") add("operating", "Payments to suppliers", share);
      else if (t === "ASSET") add("investing", share < 0 ? `Purchase of ${l.account.accountName}` : `Proceeds from ${l.account.accountName}`, share);
      else add("financing", `${share >= 0 ? "Received" : "Paid"}: ${l.account.accountName}`, share);
    }
  }
  const list = (m: Map<string, number>) => Array.from(m, ([name, amount]) => ({ name, amount: r2(amount) })).filter((x) => x.amount !== 0).sort((a, b) => b.amount - a.amount);
  const operating = list(buckets.operating), investing = list(buckets.investing), financing = list(buckets.financing);
  const sum = (xs: { amount: number }[]) => r2(xs.reduce((s, x) => s + x.amount, 0));
  const opening = r2((before._sum.debit ?? 0) - (before._sum.credit ?? 0));
  const netOperating = sum(operating), netInvesting = sum(investing), netFinancing = sum(financing);
  const netChange = r2(netOperating + netInvesting + netFinancing);
  return {
    opening, closing: r2(opening + netChange), ledgerClosing: r2((atEnd._sum.debit ?? 0) - (atEnd._sum.credit ?? 0)),
    operating, investing, financing, netOperating, netInvesting, netFinancing, netChange, hasCashAccounts: true,
  };
}

export async function trialBalanceReport(tenantId: string, p: { from?: string; to: string }) {
  return trialBalance(prisma, tenantId, { from: p.from ? startOf(p.from) : undefined, to: endOf(p.to) });
}

/** Revenue, expenses and receipts by month for a period (management view). */
export async function monthlySummary(tenantId: string, p: { from: string; to: string }) {
  const cashIds = new Set(await cashAccountIds(prisma, tenantId));
  const lines = await prisma.journalLine.findMany({
    where: { journalEntry: { tenantId, status: "POSTED", entryDate: { gte: startOf(p.from), lte: endOf(p.to) } } },
    select: { chartOfAccountId: true, debit: true, credit: true, account: { select: { accountType: true } }, journalEntry: { select: { entryDate: true } } },
  });
  const months = new Map<string, { income: number; expenses: number; cashIn: number; cashOut: number }>();
  for (const l of lines) {
    const d = l.journalEntry.entryDate;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const m = months.get(key) ?? { income: 0, expenses: 0, cashIn: 0, cashOut: 0 };
    if (l.account.accountType === "REVENUE") m.income += l.credit - l.debit;
    if (l.account.accountType === "EXPENSE") m.expenses += l.debit - l.credit;
    if (cashIds.has(l.chartOfAccountId)) { m.cashIn += l.debit; m.cashOut += l.credit; }
    months.set(key, m);
  }
  return Array.from(months, ([month, v]) => ({ month, income: r2(v.income), expenses: r2(v.expenses), surplus: r2(v.income - v.expenses), cashIn: r2(v.cashIn), cashOut: r2(v.cashOut) })).sort((a, b) => a.month.localeCompare(b.month));
}
