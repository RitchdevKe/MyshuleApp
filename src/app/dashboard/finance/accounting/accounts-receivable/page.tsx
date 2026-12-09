import React from "react";
import Link from "next/link";
import { Plus, Search, FileText } from "lucide-react";
import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getActor } from "@/lib/ownership";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 50;
const DAY = 86400000;

export default async function AccountsReceivablePage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const sp = await searchParams;
  const { tenantId } = await getActor();
  const q = (sp.q ?? "").trim();
  const status = sp.status ?? "OPEN";
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const now = new Date();

  const open: Prisma.InvoiceWhereInput = { tenantId, status: { in: ["UNPAID", "PARTIALLY_PAID"] }, balanceDue: { gt: 0 } };
  const where: Prisma.InvoiceWhereInput = {
    tenantId,
    ...(status === "OPEN" ? { status: { in: ["UNPAID", "PARTIALLY_PAID"] }, balanceDue: { gt: 0 } }
      : status === "OVERDUE" ? { status: { in: ["UNPAID", "PARTIALLY_PAID"] }, balanceDue: { gt: 0 }, dueDate: { lt: now } }
      : status === "ALL" ? {} : { status: status as any }),
    ...(q ? { OR: [
      { invoiceNumber: { contains: q, mode: "insensitive" } },
      { student: { firstName: { contains: q, mode: "insensitive" } } },
      { student: { lastName: { contains: q, mode: "insensitive" } } },
      { student: { admissionNumber: { contains: q, mode: "insensitive" } } },
    ] } : {}),
  };

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const [openInvoices, invoices, count, collected, ledger] = await Promise.all([
    prisma.invoice.findMany({ where: open, select: { balanceDue: true, dueDate: true } }),
    prisma.invoice.findMany({
      where,
      include: { student: { select: { firstName: true, lastName: true, admissionNumber: true } } },
      orderBy: [{ dueDate: "asc" }, { invoiceNumber: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.invoice.count({ where }),
    prisma.payment.aggregate({ where: { tenantId, paymentDate: { gte: startOfMonth }, status: { notIn: ["REVERSED", "FAILED"] } }, _sum: { amount: true } }),
    prisma.journalLine.aggregate({
      where: { account: { tenantId, systemKey: "FEES_RECEIVABLE" }, journalEntry: { tenantId, status: "POSTED" } },
      _sum: { debit: true, credit: true },
    }),
  ]);

  const aging = { current: 0, d30: 0, d60: 0, d90: 0, over90: 0 };
  let outstanding = 0;
  for (const inv of openInvoices) {
    outstanding += inv.balanceDue;
    const late = Math.floor((now.getTime() - inv.dueDate.getTime()) / DAY);
    if (late <= 0) aging.current += inv.balanceDue;
    else if (late <= 30) aging.d30 += inv.balanceDue;
    else if (late <= 60) aging.d60 += inv.balanceDue;
    else if (late <= 90) aging.d90 += inv.balanceDue;
    else aging.over90 += inv.balanceDue;
  }
  const ledgerBalance = (ledger._sum.debit ?? 0) - (ledger._sum.credit ?? 0);
  const k = (n: number) => `KSh ${Math.round(n).toLocaleString()}`;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const link = (p: Record<string, string | number>) => {
    const u = new URLSearchParams({ ...(q ? { q } : {}), status, ...Object.fromEntries(Object.entries(p).map(([a, b]) => [a, String(b)])) });
    return `?${u}`;
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white/80 p-5 rounded-3xl border border-slate-200/80 shadow-sm">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Outstanding (open invoices)</p>
          <p className="text-2xl font-black text-slate-800">{k(outstanding)}</p>
          <p className="text-xs text-slate-500 mt-1">{openInvoices.length} invoices</p>
        </div>
        <div className="bg-rose-50/80 p-5 rounded-3xl border border-rose-100 shadow-sm">
          <p className="text-xs font-bold text-rose-500 uppercase tracking-wider mb-1">Overdue</p>
          <p className="text-2xl font-black text-rose-700">{k(outstanding - aging.current)}</p>
        </div>
        <div className="bg-emerald-50/80 p-5 rounded-3xl border border-emerald-100 shadow-sm">
          <p className="text-xs font-bold text-emerald-600 uppercase tracking-wider mb-1">Collected (this month)</p>
          <p className="text-2xl font-black text-emerald-700">{k(collected._sum.amount ?? 0)}</p>
        </div>
        <Link href="/dashboard/finance/student-billing/billing" className="w-full bg-primary-900 hover:bg-primary-800 p-5 rounded-3xl shadow-sm flex flex-col items-center justify-center gap-2 text-white">
          <Plus className="w-6 h-6" />
          <span className="font-bold text-sm">Bill students</span>
          <span className="text-xs text-primary-200">Invoices are raised in Student Billing</span>
        </Link>
      </div>

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-5">
        <h3 className="font-black text-slate-800 mb-3">Aging of open balances</h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
          {[["Not yet due", aging.current], ["1-30 days", aging.d30], ["31-60 days", aging.d60], ["61-90 days", aging.d90], ["Over 90 days", aging.over90]].map(([l, v]) => (
            <div key={l as string} className="bg-slate-50 rounded-xl p-3"><p className="text-xs font-bold text-slate-500">{l}</p><p className="font-black text-slate-800">{k(v as number)}</p></div>
          ))}
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Fees Receivable in the general ledger: <strong>{k(ledgerBalance)}</strong>
          {Math.abs(ledgerBalance - outstanding) >= 1 && " (differs from open invoices: receipts not matched to invoices, overpayments, or documents not yet posted to the ledger)."}
        </p>
      </div>

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col min-h-[400px]">
        <form className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input name="q" defaultValue={q} placeholder="Student, admission no. or invoice no." className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm" />
          </div>
          <select name="status" defaultValue={status} className="px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600">
            <option value="OPEN">Open</option>
            <option value="OVERDUE">Overdue</option>
            <option value="PAID">Paid</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="ALL">All</option>
          </select>
          <button className="px-4 py-3 bg-primary-900 text-white rounded-xl text-sm font-bold">Filter</button>
        </form>
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-primary-900 text-[11px] uppercase tracking-wider text-white font-black">
              <tr>
                <th className="p-4 pl-6">Invoice No.</th>
                <th className="p-4">Student</th>
                <th className="p-4">Dates</th>
                <th className="p-4 text-right">Total</th>
                <th className="p-4 text-right">Balance</th>
                <th className="p-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="text-sm font-medium text-slate-700 divide-y divide-slate-100/80">
              {invoices.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-slate-500">No invoices match.</td></tr>
              ) : invoices.map((inv) => {
                const overdue = inv.balanceDue > 0 && inv.dueDate < now && (inv.status === "UNPAID" || inv.status === "PARTIALLY_PAID");
                const label = overdue ? "Overdue" : inv.status === "PARTIALLY_PAID" ? "Partial" : inv.status.charAt(0) + inv.status.slice(1).toLowerCase();
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/50">
                    <td className="p-4 pl-6"><div className="flex items-center gap-3"><FileText className="w-4 h-4 text-primary-900" /><span className="font-bold text-slate-800">{inv.invoiceNumber}</span></div></td>
                    <td className="p-4"><div className="font-bold">{inv.student.firstName} {inv.student.lastName}</div><div className="text-xs text-slate-400">{inv.student.admissionNumber}</div></td>
                    <td className="p-4"><div>{inv.issueDate.toLocaleDateString("en-KE")}</div><div className="text-xs text-slate-400">Due {inv.dueDate.toLocaleDateString("en-KE")}</div></td>
                    <td className="p-4 text-right">{inv.totalAmount.toLocaleString()}</td>
                    <td className="p-4 text-right font-black text-slate-800">{inv.balanceDue.toLocaleString()}</td>
                    <td className="p-4 text-center">
                      <span className={`inline-flex px-2.5 py-1 rounded-md text-[11px] font-black uppercase ${overdue ? "bg-rose-50 text-rose-700" : inv.status === "PAID" ? "bg-green-50 text-green-700" : inv.status === "PARTIALLY_PAID" ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700"}`}>{label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-slate-100 flex items-center justify-between text-sm text-slate-500">
          <span>{count.toLocaleString()} invoices · page {page} of {pages}</span>
          <div className="flex gap-1">
            {page > 1 ? <Link href={link({ page: page - 1 })} className="px-3 py-1 border border-slate-200 bg-white rounded">Prev</Link> : <span className="px-3 py-1 border border-slate-200 rounded opacity-50">Prev</span>}
            {page < pages ? <Link href={link({ page: page + 1 })} className="px-3 py-1 border border-slate-200 bg-white rounded">Next</Link> : <span className="px-3 py-1 border border-slate-200 rounded opacity-50">Next</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
