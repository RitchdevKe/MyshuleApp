import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import { accountBalances, isDebitNormal, sourceLabels } from "@/lib/ledger";
import GeneralLedgerClient, { type GlLine } from "./general-ledger-client";
import { getUnpostedCounts } from "./actions";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 100;
const r2 = (n: number) => Math.round(n * 100) / 100;

export default async function GeneralLedgerPage({ searchParams }: { searchParams: Promise<{ account?: string; from?: string; to?: string; page?: string }> }) {
  const sp = await searchParams;
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const from = isDate(sp.from) ? sp.from! : "";
  const to = isDate(sp.to) ? sp.to! : "";
  const fromDate = from ? new Date(`${from}T00:00:00`) : undefined;
  const toDate = to ? new Date(`${to}T23:59:59.999`) : undefined;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);

  const [periodBalances, allTime, unposted] = await Promise.all([
    accountBalances(prisma, tenantId, { from: fromDate, to: toDate }),
    accountBalances(prisma, tenantId, { to: toDate }),
    getUnpostedCounts(),
  ]);
  const accounts = allTime.map((a) => ({ id: a.id, accountCode: a.accountCode, accountName: a.accountName, accountType: a.accountType }));
  const selected = sp.account && sp.account !== "all" ? allTime.find((a) => a.id === sp.account) : undefined;

  const stats = { ASSET: 0, LIABILITY: 0, REVENUE: 0, EXPENSE: 0 } as Record<string, number>;
  allTime.forEach((a) => { if (a.accountType in stats) stats[a.accountType] += a.balance; });
  const periodByAccount = new Map(periodBalances.map((b) => [b.id, b]));
  const summary = allTime
    .filter((a) => a.debit || a.credit)
    .map((a) => {
      const p = periodByAccount.get(a.id)!;
      return { id: a.id, code: a.accountCode, name: a.accountName, type: a.accountType, debit: p.debit, credit: p.credit, closing: a.balance };
    });

  let lines: GlLine[] = [];
  let opening = 0;
  let closing = 0;
  let totalLines = 0;
  if (selected) {
    const debitNormal = isDebitNormal(selected.accountType);
    if (fromDate) {
      const prior = await prisma.journalLine.aggregate({
        where: { chartOfAccountId: selected.id, journalEntry: { tenantId, status: "POSTED", entryDate: { lt: fromDate } } },
        _sum: { debit: true, credit: true },
      });
      const d = prior._sum.debit ?? 0, c = prior._sum.credit ?? 0;
      opening = r2(debitNormal ? d - c : c - d);
    }
    const all = await prisma.journalLine.findMany({
      where: {
        chartOfAccountId: selected.id,
        journalEntry: { tenantId, status: "POSTED", ...(fromDate || toDate ? { entryDate: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } } : {}) },
      },
      select: {
        id: true, debit: true, credit: true, description: true,
        journalEntry: { select: { id: true, entryNumber: true, entryDate: true, description: true, sourceType: true, sourceId: true, createdById: true, reversalOfId: true } },
      },
      orderBy: [{ journalEntry: { entryDate: "asc" } }, { journalEntry: { entryNumber: "asc" } }],
    });
    totalLines = all.length;
    let running = opening;
    const withBal = all.map((l) => {
      running = r2(running + (debitNormal ? l.debit - l.credit : l.credit - l.debit));
      return { l, balance: running };
    });
    closing = running;
    const slice = withBal.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const entries = slice.map((x) => x.l.journalEntry);
    const [names, labels] = await Promise.all([userNames(tenantId, entries.map((e) => e.createdById)), sourceLabels(prisma, tenantId, entries)]);
    lines = slice.map(({ l, balance }) => ({
      id: l.id,
      date: l.journalEntry.entryDate.toISOString(),
      entryNumber: l.journalEntry.entryNumber,
      description: l.description || l.journalEntry.description,
      sourceType: l.journalEntry.reversalOfId ? `${l.journalEntry.sourceType ?? "ENTRY"} REVERSAL` : l.journalEntry.sourceType,
      sourceLabel: l.journalEntry.sourceType && l.journalEntry.sourceId ? labels.get(`${l.journalEntry.sourceType}:${l.journalEntry.sourceId}`) ?? null : null,
      postedBy: l.journalEntry.createdById ? names.get(l.journalEntry.createdById) ?? "Unknown user" : "System (legacy)",
      debit: l.debit,
      credit: l.credit,
      balance,
    }));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-800">General Ledger</h1>
        <p className="text-slate-500 font-medium">Account activity from posted journals, with running balances and the document behind every line.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { label: "Total Assets", value: stats.ASSET, color: "text-blue-600" },
          { label: "Total Liabilities", value: stats.LIABILITY, color: "text-rose-600" },
          { label: "Total Revenue", value: stats.REVENUE, color: "text-emerald-600" },
          { label: "Total Expenses", value: stats.EXPENSE, color: "text-amber-600" },
        ].map((s) => (
          <div key={s.label} className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-5 flex flex-col gap-2">
            <span className="text-sm font-bold text-slate-500">{s.label}{to ? ` (to ${to})` : ""}</span>
            <span className={`text-2xl font-black ${s.color}`}>KSh {r2(s.value).toLocaleString()}</span>
          </div>
        ))}
      </div>
      <GeneralLedgerClient
        accounts={accounts}
        summary={summary}
        selected={selected ? { id: selected.id, code: selected.accountCode, name: selected.accountName, type: selected.accountType } : null}
        lines={lines}
        opening={opening}
        closing={closing}
        filters={{ from, to, page, pageSize: PAGE_SIZE, total: totalLines }}
        unposted={unposted}
      />
    </div>
  );
}
