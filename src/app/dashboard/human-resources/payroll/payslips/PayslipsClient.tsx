"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Search, Download, Eye, Printer, X } from "lucide-react";
import type { PayslipBreakdown } from "../_lib/statutory";

type Payslip = {
  id: string;
  basicPay: number;
  allowances: number;
  deductions: number;
  netPay: number;
  breakdown: unknown;
  status: string;
  staff: { firstName: string; lastName: string; employeeNumber: string; jobTitle: string; department: string };
  payrollRun: { id: string; period: string; date: string; status: string };
};
type RunOption = { id: string; period: string; status: string };

const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function lines(p: Payslip) {
  const b = (p.breakdown ?? null) as PayslipBreakdown | null;
  const earnings: [string, number][] = [["Basic pay", p.basicPay], ...((b?.allowanceItems ?? []).map((i) => [i.name, i.amount] as [string, number]))];
  if (!b?.allowanceItems?.length && p.allowances) earnings.push(["Allowances", p.allowances]);
  const deductions: [string, number][] = b
    ? [["PAYE", b.paye], ["NSSF", b.nssf], ["SHA", b.sha], ["Housing Levy", b.housingLevy], ...b.otherItems.map((i) => [i.name, i.amount] as [string, number])]
    : [["Total deductions", p.deductions]];
  return { b, earnings, deductions: deductions.filter(([, v]) => v > 0) };
}

function printHtml(p: Payslip, school: string) {
  const { b, earnings, deductions } = lines(p);
  const row = ([k, v]: [string, number]) => `<tr><td>${esc(k)}</td><td class="r">${money(v)}</td></tr>`;
  return `<!DOCTYPE html><html><head><title>Payslip ${esc(p.staff.employeeNumber)} ${esc(p.payrollRun.period)}</title>
<style>body{font-family:Arial,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0}h2{font-size:14px;margin:18px 0 6px;border-bottom:1px solid #999}
table{width:100%;border-collapse:collapse;font-size:13px}td{padding:4px 0}.r{text-align:right}.tot td{font-weight:bold;border-top:1px solid #999}
.meta{font-size:13px;margin-top:8px}.net{font-size:16px;font-weight:bold;margin-top:16px;padding:8px;background:#eee}.small{font-size:11px;color:#555;margin-top:16px}</style></head><body>
<h1>${esc(school)}</h1><div>PAYSLIP - ${esc(p.payrollRun.period)}</div>
<div class="meta">${esc(p.staff.firstName)} ${esc(p.staff.lastName)} &middot; ${esc(p.staff.employeeNumber)} &middot; ${esc(p.staff.jobTitle)} &middot; ${esc(p.staff.department)}<br/>Pay date: ${esc(p.payrollRun.date)} &middot; Status: ${esc(p.status)}</div>
<h2>Earnings</h2><table>${earnings.map(row).join("")}<tr class="tot"><td>Gross pay</td><td class="r">${money(p.basicPay + p.allowances)}</td></tr></table>
<h2>Deductions</h2><table>${deductions.map(row).join("")}<tr class="tot"><td>Total deductions</td><td class="r">${money(p.deductions)}</td></tr></table>
${b ? `<h2>Tax computation</h2><table>${row(["Taxable pay", b.taxablePay])}${row(["Tax on taxable pay", b.payeBeforeRelief])}${row(["Personal relief", b.personalRelief])}${row(["PAYE", b.paye])}</table>
<h2>Employer contributions (not deducted)</h2><table>${row(["Employer NSSF", b.employerNssf])}${row(["Employer Housing Levy", b.employerHousingLevy])}</table>` : ""}
<div class="net">NET PAY: KES ${money(p.netPay)}</div><div class="small">Computer-generated payslip.</div>
<script>window.onload=function(){window.print()}</script></body></html>`;
}

export default function PayslipsClient({ initialPayslips, runs, runId, schoolName }: { initialPayslips: Payslip[]; runs: RunOption[]; runId: string; schoolName: string }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState<Payslip | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return initialPayslips.filter((p) => `${p.staff.firstName} ${p.staff.lastName} ${p.staff.employeeNumber} ${p.staff.department}`.toLowerCase().includes(q));
  }, [initialPayslips, search]);
  const totals = filtered.reduce((t, p) => ({ gross: t.gross + p.basicPay + p.allowances, ded: t.ded + p.deductions, net: t.net + p.netPay }), { gross: 0, ded: 0, net: 0 });

  const print = (p: Payslip) => {
    const w = window.open("", "_blank", "width=800,height=900");
    if (!w) return setNotice("Your browser blocked the print window. Allow pop-ups for this site and try again.");
    w.document.write(printHtml(p, schoolName));
    w.document.close();
  };

  const exportCsv = () => {
    const head = ["Period", "Employee No", "Name", "Department", "Basic", "Allowances", "Gross", "PAYE", "NSSF", "SHA", "Housing Levy", "Other", "Total deductions", "Net", "Status"];
    const body = filtered.map((p) => {
      const b = p.breakdown as PayslipBreakdown | null;
      return [p.payrollRun.period, p.staff.employeeNumber, `${p.staff.firstName} ${p.staff.lastName}`, p.staff.department, p.basicPay, p.allowances, p.basicPay + p.allowances, b?.paye ?? "", b?.nssf ?? "", b?.sha ?? "", b?.housingLevy ?? "", b?.other ?? "", p.deductions, p.netPay, p.status];
    });
    const csv = [head, ...body].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `payslips-${runs.find((r) => r.id === runId)?.period ?? "all"}.csv`.replace(/\s+/g, "-");
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const view = viewing ? lines(viewing) : null;

  return (
    <div className="space-y-6">
      <div className="bg-white/80 border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex flex-col lg:flex-row justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-slate-800 flex items-center gap-2"><FileText className="w-5 h-5 text-slate-400" /> Payslips</h2>
            <p className="text-sm font-medium text-slate-500">{filtered.length} payslip(s) · gross KES {money(totals.gross)} · deductions KES {money(totals.ded)} · net KES {money(totals.net)}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <select aria-label="Payroll run" value={runId} onChange={(e) => router.push(`/dashboard/human-resources/payroll/payslips?run=${e.target.value}`)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold">
              {runs.map((r) => <option key={r.id} value={r.id}>{r.period} ({r.status})</option>)}
              <option value="all">All runs</option>
            </select>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search staff..." className="pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium w-52" />
            </div>
            <button onClick={exportCsv} disabled={!filtered.length} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl font-bold text-sm disabled:opacity-50"><Download className="w-4 h-4" /> Export CSV</button>
          </div>
        </div>
        {notice && <p className="px-6 py-3 text-sm font-bold text-rose-700 bg-rose-50">{notice}</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50/50 border-b border-slate-100 text-xs font-black text-slate-500 uppercase tracking-wider">
                <th className="p-4">Employee</th>
                <th className="p-4">Period</th>
                <th className="p-4 text-right">Gross</th>
                <th className="p-4 text-right">Deductions</th>
                <th className="p-4 text-right">Net pay</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/50" data-payslip={p.staff.employeeNumber}>
                  <td className="p-4">
                    <p className="font-bold text-slate-800">{p.staff.firstName} {p.staff.lastName}</p>
                    <p className="text-xs text-slate-400">{p.staff.employeeNumber} · {p.staff.department}</p>
                  </td>
                  <td className="p-4 text-sm font-medium text-slate-600">{p.payrollRun.period}</td>
                  <td className="p-4 text-sm font-bold text-slate-700 text-right">{money(p.basicPay + p.allowances)}</td>
                  <td className="p-4 text-sm font-medium text-rose-600 text-right">{money(p.deductions)}</td>
                  <td className="p-4 text-sm font-black text-slate-800 text-right">{money(p.netPay)}</td>
                  <td className="p-4"><span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-600">{p.status}</span></td>
                  <td className="p-4">
                    <div className="flex justify-end gap-1">
                      <button title="View" aria-label="View payslip" onClick={() => setViewing(p)} className="p-2 text-slate-400 hover:text-primary-900 hover:bg-slate-100 rounded-lg"><Eye className="w-4 h-4" /></button>
                      <button title="Print" aria-label="Print payslip" onClick={() => print(p)} className="p-2 text-slate-400 hover:text-primary-900 hover:bg-slate-100 rounded-lg"><Printer className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="p-10 text-center text-slate-500 font-medium">{runs.length ? "No payslips match." : "No payslips yet. Create a payroll run under Payroll Runs to generate them."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {viewing && view && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center">
              <div>
                <h3 className="font-black text-slate-800 text-lg">{viewing.staff.firstName} {viewing.staff.lastName}</h3>
                <p className="text-xs font-medium text-slate-500">{viewing.staff.employeeNumber} · {viewing.payrollRun.period} · {viewing.status}</p>
              </div>
              <button onClick={() => setViewing(null)} className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-sm" data-testid="payslip-detail">
              <Section title="Earnings" rows={view.earnings} total={["Gross pay", viewing.basicPay + viewing.allowances]} />
              <Section title="Deductions" rows={view.deductions} total={["Total deductions", viewing.deductions]} />
              {view.b && (
                <Section title="Employer contributions" rows={[["Employer NSSF", view.b.employerNssf], ["Employer Housing Levy", view.b.employerHousingLevy]]} />
              )}
              <div className="flex justify-between bg-primary-50 rounded-xl px-4 py-3 font-black text-primary-900"><span>Net pay</span><span>KES {money(viewing.netPay)}</span></div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button onClick={() => setViewing(null)} className="px-4 py-2.5 text-slate-600 hover:bg-slate-50 rounded-xl font-bold text-sm">Close</button>
              <button onClick={() => print(viewing)} className="px-5 py-2.5 bg-primary-900 text-white rounded-xl font-bold text-sm flex items-center gap-2"><Printer className="w-4 h-4" /> Print</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, rows, total }: { title: string; rows: [string, number][]; total?: [string, number] }) {
  return (
    <div>
      <p className="text-xs font-black text-slate-400 uppercase tracking-wider mb-1">{title}</p>
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between py-1"><span className="text-slate-600">{k}</span><span className="font-bold text-slate-800">{money(v)}</span></div>
      ))}
      {total && <div className="flex justify-between py-1 border-t border-slate-200 font-black"><span>{total[0]}</span><span>{money(total[1])}</span></div>}
    </div>
  );
}
