"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Search, ShieldAlert } from "lucide-react";
import type { getDebtors } from "./actions";

type Data = Awaited<ReturnType<typeof getDebtors>>;
type BucketKey = "all" | "current" | "d30" | "d60" | "d90";

const money = (n: number) => `KSh ${Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;
const BUCKETS: { key: Exclude<BucketKey, "all">; label: string }[] = [
  { key: "current", label: "0 - 30 Days" },
  { key: "d30", label: "31 - 60 Days" },
  { key: "d60", label: "61 - 90 Days" },
  { key: "d90", label: "90+ Days (Critical)" },
];

export default function DebtorsClient({ data }: { data: Data }) {
  const [q, setQ] = useState("");
  const [bucket, setBucket] = useState<BucketKey>("all");

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.debtors.filter((d) =>
      (bucket === "all" || d[bucket] > 0) &&
      (!s || d.name.toLowerCase().includes(s) || d.admissionNumber.toLowerCase().includes(s) || d.parent.toLowerCase().includes(s) || d.className.toLowerCase().includes(s)),
    );
  }, [data.debtors, q, bucket]);

  const exportCsv = () => {
    const head = ["Student", "Adm No", "Class", "Parent", "Phone", "Invoices", "0-30", "31-60", "61-90", "90+", "Total", "Oldest days overdue"];
    const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = rows.map((d) => [d.name, d.admissionNumber, d.className, d.parent, d.phone, d.invoices, d.current, d.d30, d.d60, d.d90, d.total, d.oldestDays].map(cell).join(","));
    const blob = new Blob([[head.map(cell).join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `debtors-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <button onClick={() => setBucket("all")} className={`text-left bg-rose-50/50 p-5 rounded-3xl border shadow-sm ${bucket === "all" ? "border-rose-400 ring-2 ring-rose-200" : "border-rose-100"}`}>
          <p className="text-xs font-black text-rose-500 uppercase tracking-wider mb-1">Total Arrears</p>
          <p className="text-2xl font-black text-rose-700" data-testid="debt-total">{money(data.totals.total)}</p>
          <p className="text-xs text-rose-400 font-semibold">{data.debtors.length} students, {data.totals.invoices} invoices</p>
        </button>
        {BUCKETS.map((b) => (
          <button key={b.key} onClick={() => setBucket(b.key)}
            className={`text-left p-5 rounded-3xl border shadow-sm ${b.key === "d90" ? "bg-rose-600 text-white border-rose-500" : "bg-white/60 border-slate-200/80"} ${bucket === b.key ? "ring-2 ring-primary-300" : ""}`}>
            <div className="flex justify-between">
              <p className={`text-xs font-bold uppercase tracking-wider mb-1 ${b.key === "d90" ? "text-rose-200" : "text-slate-500"}`}>{b.label}</p>
              {b.key === "d90" && <ShieldAlert className="w-5 h-5 text-rose-300" />}
            </div>
            <p className={`text-2xl font-black ${b.key === "d90" ? "" : "text-slate-800"}`} data-testid={`debt-${b.key}`}>{money(data.totals[b.key])}</p>
          </button>
        ))}
      </div>

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row justify-between gap-3 bg-slate-50/50">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student, adm no, parent, class..." className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-semibold">{rows.length} debtor(s){bucket !== "all" ? ` with a ${BUCKETS.find((b) => b.key === bucket)?.label} balance` : ""}</span>
            <button onClick={exportCsv} disabled={!rows.length} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm disabled:opacity-50">
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>
        </div>
        <p className="px-5 py-2 text-xs text-slate-500 border-b border-slate-100">
          Automated SMS / email reminders need a messaging gateway, which isn't connected yet. Export the list to follow up by phone.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 font-black border-b border-slate-100">
              <tr>
                <th className="p-3 pl-5">Student</th><th className="p-3">Parent / phone</th>
                <th className="p-3 text-right">0-30</th><th className="p-3 text-right">31-60</th><th className="p-3 text-right">61-90</th><th className="p-3 text-right">90+</th>
                <th className="p-3 text-right">Total</th><th className="p-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 && <tr><td colSpan={8} className="p-8 text-center text-slate-500">{data.debtors.length ? "No debtors match." : "No outstanding balances. Every invoice is paid."}</td></tr>}
              {rows.map((d) => (
                <tr key={d.studentId} className="hover:bg-slate-50/60">
                  <td className="p-3 pl-5"><div className="font-bold text-slate-800">{d.name}</div><div className="text-xs text-slate-400">{d.admissionNumber}{d.className ? ` - ${d.className}` : ""} - {d.invoices} invoice(s)</div></td>
                  <td className="p-3 text-slate-600">{d.parent || "-"}<div className="text-xs text-slate-400">{d.phone}</div></td>
                  <td className="p-3 text-right">{d.current ? money(d.current) : "-"}</td>
                  <td className="p-3 text-right">{d.d30 ? money(d.d30) : "-"}</td>
                  <td className="p-3 text-right">{d.d60 ? money(d.d60) : "-"}</td>
                  <td className="p-3 text-right font-semibold text-rose-600">{d.d90 ? money(d.d90) : "-"}</td>
                  <td className="p-3 text-right font-black">{money(d.total)}</td>
                  <td className="p-3"><Link href="/dashboard/finance/collections/payments-receipts?new=1" className="text-xs font-bold text-primary-700 hover:underline whitespace-nowrap">Receive payment</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
