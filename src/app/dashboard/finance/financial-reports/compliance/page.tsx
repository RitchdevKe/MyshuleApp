import React from "react";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import { trialBalance } from "@/lib/ledger";
import { getUnpostedCounts } from "../../accounting/general-ledger/actions";
import { money } from "../_lib/ui";

export const dynamic = "force-dynamic";
const FINANCE_ENTITIES = ["JournalEntry", "ChartOfAccount", "FinancialYear", "Invoice", "Payment", "Refund", "PurchaseOrder", "Asset", "BankAccount", "PettyCashTransaction", "CustomReport"];

/** Ledger integrity checks and the finance audit trail. */
export default async function CompliancePage() {
  const { tenantId } = await getActor();
  const [tb, unbalanced, emptyEntries, noOwner, unposted, closedYears, logs] = await Promise.all([
    trialBalance(prisma, tenantId),
    prisma.$queryRaw<{ entryNumber: string; dr: number; cr: number }[]>`
      SELECT e."entryNumber", COALESCE(SUM(l.debit),0)::float AS dr, COALESCE(SUM(l.credit),0)::float AS cr
      FROM "JournalEntry" e JOIN "JournalLine" l ON l."journalEntryId" = e.id
      WHERE e."tenantId" = ${tenantId} AND e.status = 'POSTED'
      GROUP BY e.id, e."entryNumber" HAVING ABS(SUM(l.debit) - SUM(l.credit)) > 0.005 LIMIT 20`,
    prisma.journalEntry.count({ where: { tenantId, lines: { none: {} } } }),
    prisma.journalEntry.count({ where: { tenantId, createdById: null } }),
    getUnpostedCounts(),
    prisma.financialYear.findMany({ where: { tenantId, isClosed: true }, select: { name: true, _count: { select: { journalEntries: true } } } }),
    prisma.auditLog.findMany({ where: { tenantId, entityName: { in: FINANCE_ENTITIES } }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  const names = await userNames(tenantId, logs.map((l) => l.userId));
  const unpostedTotal = unposted.invoices + unposted.payments + unposted.refunds;
  const checks = [
    { ok: tb.balanced, label: "Trial balance balances", detail: `Debits ${money(tb.totalDebit)} / credits ${money(tb.totalCredit)}` },
    { ok: unbalanced.length === 0, label: "Every posted entry balances", detail: unbalanced.length ? `Unbalanced: ${unbalanced.map((u) => u.entryNumber).join(", ")}` : "No unbalanced entries" },
    { ok: unpostedTotal === 0, label: "All fee documents are in the ledger", detail: unpostedTotal ? `${unposted.invoices} invoices, ${unposted.payments} receipts, ${unposted.refunds} refunds not posted` : "Nothing waiting", link: unpostedTotal ? "/dashboard/finance/accounting/general-ledger" : undefined },
    { ok: emptyEntries === 0, label: "No journal entries without lines", detail: emptyEntries ? `${emptyEntries} entries have no lines (legacy imports)` : "None" },
    { ok: noOwner === 0, label: "Every entry records who posted it", detail: noOwner ? `${noOwner} entries have no poster recorded (legacy)` : "All traceable" },
  ];
  return (
    <div className="space-y-8">
      <div className="flex justify-between items-center print:hidden">
        <div>
          <h2 className="text-xl font-black text-slate-800">Compliance &amp; Audit</h2>
          <p className="text-sm text-slate-500 mt-1">Ledger integrity checks and the latest finance changes from the audit log.</p>
        </div>
      </div>
      <div className="rounded-3xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-primary-900 text-white text-xs uppercase"><tr><th className="px-6 py-3">Check</th><th className="px-6 py-3">Result</th><th className="px-6 py-3">Details</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {checks.map((c) => (
              <tr key={c.label}>
                <td className="px-6 py-3 font-semibold">{c.label}</td>
                <td className="px-6 py-3"><span className={`px-2 py-1 rounded text-xs font-black ${c.ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{c.ok ? "PASS" : "ATTENTION"}</span></td>
                <td className="px-6 py-3 text-slate-600">{c.detail}{c.link && <> · <Link href={c.link} className="text-primary-700 font-bold underline">Fix</Link></>}</td>
              </tr>
            ))}
            <tr>
              <td className="px-6 py-3 font-semibold">Closed financial years</td>
              <td className="px-6 py-3 text-xs">{closedYears.length}</td>
              <td className="px-6 py-3 text-slate-600">{closedYears.length ? closedYears.map((y) => `${y.name} (${y._count.journalEntries} entries)`).join(", ") : "No year is closed yet"}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="rounded-3xl border border-slate-200 overflow-hidden">
        <div className="p-4 bg-slate-50 font-black text-slate-800">Recent finance activity</div>
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-500"><tr><th className="px-6 py-2">When</th><th className="px-6 py-2">Who</th><th className="px-6 py-2">Action</th><th className="px-6 py-2">Record</th><th className="px-6 py-2">Details</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? <tr><td colSpan={5} className="px-6 py-8 text-center text-slate-500">No finance changes recorded yet.</td></tr> : logs.map((l) => (
              <tr key={l.id}>
                <td className="px-6 py-2 whitespace-nowrap text-xs">{l.createdAt.toLocaleString("en-KE")}</td>
                <td className="px-6 py-2 text-xs">{names.get(l.userId) ?? "Unknown"}</td>
                <td className="px-6 py-2 text-xs font-bold">{l.action}</td>
                <td className="px-6 py-2 text-xs">{l.entityName}</td>
                <td className="px-6 py-2 text-xs text-slate-500 max-w-md truncate">{l.details ? JSON.stringify(l.details) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
