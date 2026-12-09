import React from "react";
import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getActor, userNames } from "@/lib/ownership";
import { sourceLabels } from "@/lib/ledger";
import JournalClient, { type JournalRow } from "./JournalClient";
import { FileText, Calculator, CheckCircle2, PenLine } from "lucide-react";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 50;

export default async function JournalsPage({ searchParams }: { searchParams: Promise<{ q?: string; source?: string; page?: string }> }) {
  const sp = await searchParams;
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const q = (sp.q ?? "").trim();
  const source = sp.source ?? "ALL";
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);

  const where: Prisma.JournalEntryWhereInput = {
    tenantId,
    ...(source === "ALL" ? {} : source === "OTHER" ? { sourceType: null } : { sourceType: source }),
    ...(q ? { OR: [{ entryNumber: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] } : {}),
  };

  const [entries, filteredCount, totalEntries, manualCount, bySource, postedSum, accounts, reversedIds] = await Promise.all([
    prisma.journalEntry.findMany({
      where,
      include: { lines: { include: { account: { select: { accountCode: true, accountName: true } } } } },
      orderBy: [{ entryDate: "desc" }, { entryNumber: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.journalEntry.count({ where }),
    prisma.journalEntry.count({ where: { tenantId } }),
    prisma.journalEntry.count({ where: { tenantId, sourceType: "MANUAL", reversalOfId: null } }),
    prisma.journalEntry.groupBy({ by: ["sourceType"], where: { tenantId }, _count: { _all: true } }),
    prisma.journalLine.aggregate({ where: { journalEntry: { tenantId, status: "POSTED" } }, _sum: { debit: true } }),
    prisma.chartOfAccount.findMany({ where: { tenantId, isActive: true }, orderBy: { accountCode: "asc" }, select: { id: true, accountCode: true, accountName: true } }),
    prisma.journalEntry.findMany({ where: { tenantId, reversalOfId: { not: null } }, select: { reversalOfId: true, entryNumber: true } }),
  ]);

  const reversedBy = new Map(reversedIds.map((r) => [r.reversalOfId as string, r.entryNumber]));
  const [names, labels] = await Promise.all([
    userNames(tenantId, entries.map((e) => e.createdById)),
    sourceLabels(prisma, tenantId, entries),
  ]);
  const numberById = new Map(entries.map((e) => [e.id, e.entryNumber]));
  const missingOrig = entries.filter((e) => e.reversalOfId && !numberById.has(e.reversalOfId)).map((e) => e.reversalOfId as string);
  if (missingOrig.length) {
    (await prisma.journalEntry.findMany({ where: { tenantId, id: { in: missingOrig } }, select: { id: true, entryNumber: true } })).forEach((e) => numberById.set(e.id, e.entryNumber));
  }

  const journals: JournalRow[] = entries.map((e) => ({
    id: e.id,
    entryNumber: e.entryNumber,
    entryDate: e.entryDate.toISOString(),
    description: e.description,
    status: e.status,
    sourceType: e.sourceType,
    sourceLabel: e.sourceType && e.sourceId ? labels.get(`${e.sourceType}:${e.sourceId}`) ?? null : null,
    postedBy: e.createdById ? names.get(e.createdById) ?? "Unknown user" : "System (legacy)",
    reversalOf: e.reversalOfId ? numberById.get(e.reversalOfId) ?? null : null,
    reversedBy: reversedBy.get(e.id) ?? null,
    total: Math.round(e.lines.reduce((s, l) => s + l.debit, 0) * 100) / 100,
    lines: e.lines.map((l) => ({ id: l.id, account: `${l.account.accountCode} - ${l.account.accountName}`, description: l.description, debit: l.debit, credit: l.credit })),
  }));

  const sources = bySource.map((s) => ({ value: s.sourceType ?? "OTHER", count: s._count._all }));
  const card = (label: string, value: string | number, Icon: React.ElementType, tone: string) => (
    <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-5">
      <div className="flex items-center gap-4">
        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${tone}`}><Icon className="w-6 h-6" /></div>
        <div>
          <p className="text-sm font-bold text-slate-500">{label}</p>
          <h3 className="text-2xl font-black text-slate-800">{value}</h3>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div>
        <h1 className="text-3xl font-black text-slate-800">Journal Entries</h1>
        <p className="text-slate-500 mt-1">Every posting in the ledger: automatic ones from invoices, receipts and refunds, and manual journals.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {card("Total Entries", totalEntries.toLocaleString(), FileText, "bg-blue-50 text-blue-600")}
        {card("Automatic Postings", sources.filter((s) => s.value !== "MANUAL" && s.value !== "OTHER").reduce((n, s) => n + s.count, 0).toLocaleString(), CheckCircle2, "bg-green-50 text-green-600")}
        {card("Manual Journals", manualCount.toLocaleString(), PenLine, "bg-orange-50 text-orange-600")}
        {card("Total Posted Debits (KSh)", (postedSum._sum.debit ?? 0).toLocaleString(undefined, { maximumFractionDigits: 0 }), Calculator, "bg-purple-50 text-purple-600")}
      </div>
      <JournalClient
        journals={journals}
        accounts={accounts}
        sources={sources}
        filters={{ q, source, page, pageSize: PAGE_SIZE, total: filteredCount }}
      />
    </div>
  );
}
