"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PieChart, LineChart, CreditCard, BarChart3, Building } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import type { OverviewData } from "./data";

const TABS = [
  { id: "summary", label: "Summary", icon: PieChart },
  { id: "cashflow", label: "Cash Flow", icon: LineChart },
  { id: "receivables", label: "Receivables", icon: CreditCard },
  { id: "budget", label: "Budget", icon: BarChart3 },
  { id: "accounts", label: "Accounts", icon: Building },
];
const fmt = (n: number) => `KSh ${Math.round(n).toLocaleString("en-KE")}`;
const card = "bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6";

function Tile({ title, value, sub, k }: { title: string; value: string; sub?: string; k: string }) {
  return (
    <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm">
      <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{title}</p>
      <p className="text-2xl font-black text-slate-800 mt-1" data-tile={k}>{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
    </div>
  );
}

export default function FinanceOverviewClient({ data }: { data: OverviewData }) {
  const router = useRouter();
  const [tab, setTab] = useState("summary");
  const { filters, summary: s } = data;
  const go = (year: string, term: string) => router.push(`?year=${encodeURIComponent(year)}&term=${encodeURIComponent(term)}`);
  const budget = data.budgets.find((b) => ["APPROVED", "ACTIVE"].includes(b.status)) ?? data.budgets[0];

  return (
    <div className="space-y-6 pb-8">
      <div className="bg-primary-900 p-5 rounded-3xl text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Finance Overview</h1>
          <p className="text-sm text-primary-200 font-medium mt-1">{data.period.label}: {new Date(data.period.from).toLocaleDateString("en-KE")} - {new Date(data.period.to).toLocaleDateString("en-KE")}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <select aria-label="Year" value={filters.year} onChange={(e) => go(e.target.value, "all")} className="px-4 py-2.5 bg-primary-800 border border-primary-700 rounded-xl text-sm font-bold text-white">
            {(filters.years.includes(filters.year) ? filters.years : [filters.year, ...filters.years]).map((y) => <option key={y} value={y}>Year {y}</option>)}
          </select>
          <select aria-label="Term" value={filters.term} onChange={(e) => go(filters.year, e.target.value)} className="px-4 py-2.5 bg-primary-800 border border-primary-700 rounded-xl text-sm font-bold text-white">
            <option value="all">All terms</option>
            {filters.terms.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      {s.unpostedReceipts > 0 && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-sm font-semibold text-amber-800" data-unposted>
          {s.unpostedReceipts.toLocaleString()} fee receipt(s) are not yet posted to the ledger, so ledger cash and bank figures do not include them yet. Fee figures (billed, collected, outstanding) are complete.
        </div>
      )}

      <div className="flex space-x-2 overflow-x-auto pb-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTab(t.id)} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm whitespace-nowrap ${tab === t.id ? "bg-secondary-500 text-white" : "bg-white text-slate-600 border border-slate-200"}`}>
              <Icon className="w-4 h-4" />{t.label}
            </button>
          );
        })}
      </div>

      {tab === "summary" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Tile k="billed" title="Fees billed" value={fmt(s.billed)} sub={`${s.invoices.toLocaleString()} invoice(s)`} />
            <Tile k="collected" title="Collected (receipts)" value={fmt(s.collected)} sub={`${s.receipts.toLocaleString()} receipt(s) in period`} />
            <Tile k="outstanding" title="Outstanding fees" value={fmt(s.outstanding)} sub={s.collectionRate === null ? "No invoices" : `${s.collectionRate}% of billed is paid`} />
            <Tile k="overdue" title="Overdue" value={fmt(s.overdueAmount)} sub={`${s.overdueCount.toLocaleString()} invoice(s) past due`} />
            <Tile k="expenses" title="Expenses (posted)" value={fmt(s.expenses)} sub="Posted expense journal lines" />
            <Tile k="cashin" title="Ledger cash in" value={fmt(s.cashIn)} />
            <Tile k="cashout" title="Ledger cash out" value={fmt(s.cashOut)} />
            <Tile k="cash" title="Cash & bank (ledger)" value={fmt(data.cashAccounts.reduce((a, c) => a + c.balance, 0))} sub="Balance today" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className={card}>
              <div className="flex justify-between mb-3"><h3 className="font-black text-slate-800">Recent receipts</h3><Link href="/dashboard/finance/payments-receipts" className="text-xs font-bold text-primary-900">View all</Link></div>
              <ul className="divide-y divide-slate-100 text-sm">
                {data.recentPayments.map((p) => <li key={p.id} className="flex justify-between py-2"><span><b>{p.receiptNumber}</b> {p.student} <span className="text-xs text-slate-400">{new Date(p.date).toLocaleDateString("en-KE")} • {p.method.replace("_", " ")}</span></span><span className="font-black text-emerald-700">{fmt(p.amount)}</span></li>)}
                {data.recentPayments.length === 0 && <li className="py-6 text-center text-slate-500">No receipts yet.</li>}
              </ul>
            </div>
            <div className={card}>
              <div className="flex justify-between mb-3"><h3 className="font-black text-slate-800">Recent ledger entries</h3><Link href="/dashboard/finance/accounting" className="text-xs font-bold text-primary-900">Accounting</Link></div>
              <ul className="divide-y divide-slate-100 text-sm">
                {data.recentEntries.map((e) => <li key={e.id} className="flex justify-between py-2 gap-3"><span className="truncate"><b>{e.entryNumber}</b> {e.description} <span className="text-xs text-slate-400">{new Date(e.date).toLocaleDateString("en-KE")}</span></span><span className="font-black whitespace-nowrap">{fmt(e.amount)}</span></li>)}
                {data.recentEntries.length === 0 && <li className="py-6 text-center text-slate-500">Nothing posted to the ledger yet.</li>}
              </ul>
            </div>
          </div>
        </div>
      )}

      {tab === "cashflow" && (
        <div className={card}>
          <h3 className="font-black text-slate-800 mb-1">Monthly cash</h3>
          <p className="text-xs text-slate-500 mb-4">Fee receipts recorded (from receipts) next to cash in and out on the ledger (posted lines on cash, bank, mobile money and petty cash accounts).</p>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v) => fmt(Number(v))} />
                <Legend />
                <Bar dataKey="receipts" name="Fee receipts" fill="#2563eb" />
                <Bar dataKey="ledgerIn" name="Ledger cash in" fill="#10b981" />
                <Bar dataKey="ledgerOut" name="Ledger cash out" fill="#f43f5e" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {tab === "receivables" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <Tile k="ag-total" title="Total outstanding" value={fmt(data.aging.total)} />
            <Tile k="ag-0" title="Current / 0-30 days" value={fmt(data.aging.current)} />
            <Tile k="ag-31" title="31-60 days" value={fmt(data.aging.d31_60)} />
            <Tile k="ag-61" title="61-90 days" value={fmt(data.aging.d61_90)} />
            <Tile k="ag-90" title="Over 90 days" value={fmt(data.aging.over90)} />
          </div>
          <div className={card}>
            <h3 className="font-black text-slate-800 mb-3">Largest open balances</h3>
            <table className="w-full text-sm text-left">
              <thead><tr className="text-xs text-slate-500 uppercase">{["Invoice", "Student", "Due", "Status", "Balance"].map((h) => <th key={h} className="py-2">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.aging.top.map((i) => <tr key={i.id}><td className="py-2 font-bold">{i.invoiceNumber}</td><td>{i.student}</td><td>{new Date(i.dueDate).toLocaleDateString("en-KE")}</td><td className="text-xs">{i.status.replace("_", " ")}</td><td className="font-black">{fmt(i.balanceDue)}</td></tr>)}
                {data.aging.top.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-500">No outstanding invoices in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "budget" && (
        <div className={card}>
          {!budget ? (
            <div className="py-8 text-center text-slate-500">No budget for {filters.year}. <Link href="/dashboard/finance/budget-planning/budget-overview" className="font-bold text-primary-900">Create one</Link>.</div>
          ) : (
            <>
              <h3 className="font-black text-slate-800">{budget.name} ({budget.financialYear}) <span className="text-xs font-bold text-slate-500">{budget.status.replace("_", " ")}</span></h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 my-4">
                <Tile k="b-total" title="Budget" value={fmt(budget.total)} />
                <Tile k="b-actual" title="Actual (posted expenses)" value={fmt(data.budgetActual)} />
                <Tile k="b-util" title="Used" value={budget.total ? `${((data.budgetActual / budget.total) * 100).toFixed(1)}%` : "-"} />
              </div>
              <ul className="space-y-2 text-sm">
                {budget.departments.map((d) => (
                  <li key={d.name}><div className="flex justify-between font-semibold"><span>{d.name.charAt(0) + d.name.slice(1).toLowerCase()}</span><span>{fmt(d.allocated)}</span></div><div className="h-2 bg-slate-100 rounded"><div className="h-2 bg-primary-900 rounded" style={{ width: `${budget.total ? (d.allocated / budget.total) * 100 : 0}%` }} /></div></li>
                ))}
                {budget.departments.length === 0 && <li className="text-slate-500">No department allocations yet.</li>}
              </ul>
              <p className="text-xs text-slate-500 mt-3">Bars show each department&apos;s allocation. Department actuals are not tracked because expense lines carry no department.</p>
            </>
          )}
        </div>
      )}

      {tab === "accounts" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className={card}>
            <h3 className="font-black text-slate-800 mb-3">Bank accounts</h3>
            <ul className="divide-y divide-slate-100 text-sm">
              {data.banks.map((b) => <li key={b.id} className="flex justify-between py-2"><span><b>{b.name}</b> <span className="text-xs text-slate-400">{b.accountNumber}{b.isActive ? "" : " (inactive)"}</span></span><span className="font-black">{b.balance === null ? "No ledger account" : fmt(b.balance)}</span></li>)}
              {data.banks.length === 0 && <li className="py-6 text-center text-slate-500">No bank accounts. <Link href="/dashboard/finance/banking-cash/bank-accounts" className="font-bold text-primary-900">Add one</Link>.</li>}
            </ul>
          </div>
          <div className={card}>
            <h3 className="font-black text-slate-800 mb-3">Cash ledger accounts</h3>
            <ul className="divide-y divide-slate-100 text-sm">
              {data.cashAccounts.map((a) => <li key={a.code} className="flex justify-between py-2"><span><b>{a.code}</b> {a.name}</span><span className="font-black">{fmt(a.balance)}</span></li>)}
              {data.cashAccounts.length === 0 && <li className="py-6 text-center text-slate-500">Chart of accounts not set up yet.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
