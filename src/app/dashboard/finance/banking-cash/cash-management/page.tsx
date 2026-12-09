import React from "react";
import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";
import { cashLedgerAccounts, ledgerBalances } from "../_lib/ledger-read";

export const dynamic = "force-dynamic";

const fmt = (n: number) => n.toLocaleString("en-KE", { maximumFractionDigits: 2 });

/** Cash position: the ledger balance of every account that holds money, plus the petty cash boxes behind 1005. */
export default async function CashManagementPage() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const accounts = await cashLedgerAccounts(tenantId);
  const [balances, boxes, banks, unposted] = await Promise.all([
    ledgerBalances(tenantId, accounts.map((a) => a.id)),
    prisma.pettyCashAccount.findMany({ where: { tenantId }, select: { name: true, balance: true, isActive: true }, orderBy: { name: "asc" } }),
    prisma.bankAccount.findMany({ where: { tenantId }, select: { id: true, bankName: true, accountNumber: true } }),
    prisma.payment.count({ where: { tenantId, status: { notIn: ["REVERSED", "FAILED"] }, NOT: { id: { in: (await prisma.journalEntry.findMany({ where: { tenantId, sourceType: "PAYMENT", sourceId: { not: null } }, select: { sourceId: true } })).map((e) => e.sourceId as string) } } } }),
  ]);
  const bankById = new Map(banks.map((b) => [b.id, b]));
  const total = accounts.reduce((s, a) => s + (balances.get(a.id)?.balance ?? 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black text-slate-800">Cash Management</h2>
        <p className="text-sm font-medium text-slate-500 mt-1">Current cash position from the general ledger (posted journal lines only).</p>
      </div>
      {unposted > 0 && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-sm font-semibold text-amber-800" data-unposted>
          {unposted.toLocaleString()} fee receipt(s) are not yet posted to the ledger, so they are not in these balances. Post them from Accounting.
        </div>
      )}
      <div className="p-6 rounded-3xl bg-primary-900 text-white">
        <p className="text-xs font-bold uppercase text-primary-200">Total cash &amp; bank (ledger)</p>
        <p className="text-4xl font-black mt-1" data-total-cash>KSh {fmt(total)}</p>
      </div>
      {accounts.length === 0 ? (
        <div className="py-12 text-center text-slate-500">The chart of accounts has not been set up yet. It is created automatically the first time anything is posted.</div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50"><tr>{["Code", "Ledger account", "Linked to", "Debits", "Credits", "Balance"].map((h) => <th key={h} className="px-4 py-3 text-xs font-bold text-slate-500 uppercase">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.map((a) => {
                const b = balances.get(a.id);
                const bank = a.bankAccountId ? bankById.get(a.bankAccountId) : null;
                return (
                  <tr key={a.id} data-coa={a.accountCode}>
                    <td className="px-4 py-3 font-bold">{a.accountCode}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{a.accountName}</td>
                    <td className="px-4 py-3 text-slate-500">{bank ? `${bank.bankName} ${bank.accountNumber}` : a.systemKey === "PETTY_CASH" ? `${boxes.length} petty cash box(es)` : "-"}</td>
                    <td className="px-4 py-3">{fmt(b?.debit ?? 0)}</td>
                    <td className="px-4 py-3">{fmt(b?.credit ?? 0)}</td>
                    <td className="px-4 py-3 font-black">{fmt(b?.balance ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {boxes.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6">
          <h3 className="font-bold text-slate-800 mb-3">Petty cash boxes</h3>
          <ul className="divide-y divide-slate-100 text-sm">
            {boxes.map((b) => <li key={b.name} className="flex justify-between py-2"><span className="font-semibold">{b.name}{b.isActive ? "" : " (closed)"}</span><span className="font-black">KSh {fmt(b.balance)}</span></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
