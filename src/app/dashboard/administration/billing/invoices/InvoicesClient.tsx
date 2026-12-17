"use client";

import React from "react";
import Link from "next/link";
import { FileText, Info } from "lucide-react";

interface Invoice {
  id: string;
  invoiceNumber: string;
  issueDate: Date;
  totalAmount: number;
  status: string;
}

/**
 * Platform subscription invoices (what the school owes MY SHULE). These are NOT school fee invoices:
 * fee invoices and receipts are created in Finance and must never be created from here.
 */
export default function InvoicesClient({ invoices }: { invoices: Invoice[] }) {
  return (
    <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden min-h-[500px]">
      <div className="p-5 border-b border-slate-200/60 bg-slate-50/50">
        <h2 className="text-lg font-black text-slate-800">Platform Invoices</h2>
        <p className="text-sm text-slate-500 font-medium">Invoices from MY SHULE for your subscription.</p>
      </div>

      <div className="m-6 flex items-start gap-3 p-4 rounded-2xl bg-sky-50 border border-sky-100 text-sky-800 text-sm font-medium">
        <Info className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          This page is for your school&apos;s subscription only. To bill students or record fee payments, use{" "}
          <Link href="/dashboard/finance" className="font-bold underline">Finance</Link>.
        </span>
      </div>

      {invoices.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <FileText className="w-10 h-10 text-slate-300 mb-3" />
          <div className="font-bold text-slate-700">No platform invoices yet</div>
          <div className="text-sm text-slate-500 mt-1">Subscription invoices will appear here once MY SHULE issues them.</div>
        </div>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
            <tr><th className="text-left p-3">Invoice</th><th className="text-left p-3">Date</th><th className="text-right p-3">Amount</th><th className="text-left p-3">Status</th></tr>
          </thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.id} className="border-t border-slate-100">
                <td className="p-3 font-bold">{inv.invoiceNumber}</td>
                <td className="p-3">{new Date(inv.issueDate).toLocaleDateString()}</td>
                <td className="p-3 text-right">{inv.totalAmount.toLocaleString()}</td>
                <td className="p-3">{inv.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
