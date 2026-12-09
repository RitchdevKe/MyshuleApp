import React from "react";
import { getActor } from "@/lib/ownership";
import { getChartOfAccounts } from "./data";
import ChartOfAccountsClient from "./ChartOfAccountsClient";

export const dynamic = "force-dynamic";

export default async function ChartOfAccountsPage() {
  const actor = await getActor();
  const accountsData = await getChartOfAccounts(actor.tenantId);
  const fmt = (n: number) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES" }).format(n);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-black text-slate-800">Chart of Accounts</h1>
        <p className="text-slate-500 mt-1">Ledger accounts and their balances from posted journals. System accounts are used by automatic postings.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {accountsData.filter((g) => ["ASSET", "LIABILITY", "REVENUE", "EXPENSE"].includes(g.rawType)).map((group) => (
          <div key={group.rawType} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-slate-500 font-semibold text-sm">{group.type}</h3>
            <p className="text-2xl font-black text-slate-800 mt-1">{fmt(group.balance)}</p>
          </div>
        ))}
      </div>
      <ChartOfAccountsClient initialData={accountsData} />
    </div>
  );
}
