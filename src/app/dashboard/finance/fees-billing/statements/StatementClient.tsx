"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileSpreadsheet, Printer, Loader2, Download, Users } from "lucide-react";
import { getStudentStatement, type Statement } from "./actions";

type Student = { id: string; firstName: string; lastName: string; admissionNumber: string };

const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const typeStyle: Record<string, string> = {
  INVOICE: "bg-amber-100 text-amber-800",
  PAYMENT: "bg-emerald-100 text-emerald-800",
  REFUND: "bg-blue-100 text-blue-800",
  REVERSAL: "bg-rose-100 text-rose-800",
  CANCELLED: "bg-slate-200 text-slate-700",
  CORRECTION: "bg-orange-100 text-orange-800",
};

export default function StatementClient({ students, initialStudentId }: { students: Student[]; initialStudentId: string }) {
  const [filter, setFilter] = useState("");
  const [studentId, setStudentId] = useState(initialStudentId);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [statement, setStatement] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q ? students.filter((s) => `${s.firstName} ${s.lastName} ${s.admissionNumber}`.toLowerCase().includes(q)) : students;
    return list.slice(0, 300);
  }, [filter, students]);

  useEffect(() => {
    if (!studentId) {
      setStatement(null);
      return;
    }
    if (from && to && from > to) {
      setError("The start date must be before the end date.");
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    getStudentStatement(studentId, from || undefined, to || undefined)
      .then((s) => alive && setStatement(s))
      .catch(() => alive && setError("Could not load the statement."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [studentId, from, to]);

  const downloadCsv = () => {
    if (!statement?.student) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows: (string | number)[][] = [["Date", "Reference", "Type", "Description", "Debit", "Credit", "Balance"]];
    if (from) rows.push([from, "", "OPENING", "Opening balance", "", "", statement.opening]);
    statement.lines.forEach((l) => rows.push([l.date.slice(0, 10), l.ref, l.type, l.description, l.debit || "", l.credit || "", l.balance]));
    rows.push(["", "", "", "Closing balance", "", "", statement.closing]);
    const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `statement-${statement.student.admissionNumber}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/80 backdrop-blur-lg rounded-2xl border border-slate-200/80 shadow-sm p-4 print:hidden">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center"><FileSpreadsheet className="w-5 h-5" /></div>
          <div>
            <h2 className="text-lg font-bold text-slate-800">Statement of Account</h2>
            <p className="text-sm text-slate-500">Invoices, payments, refunds and the running balance for one student.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/finance/fees-billing/student-accounts" className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl font-bold text-sm">
            <Users className="w-4 h-4" /> Balances by class
          </Link>
          {statement?.student && (
            <>
              <button onClick={downloadCsv} className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl font-bold text-sm">
                <Download className="w-4 h-4" /> CSV
              </button>
              <button onClick={() => window.print()} className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-sm">
                <Printer className="w-4 h-4" /> Print
              </button>
            </>
          )}
        </div>
      </div>

      <div className="bg-white/80 backdrop-blur-lg rounded-3xl border border-slate-200/80 shadow-sm p-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6 print:hidden">
          <div className="md:col-span-2">
            <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="st-student">Student</label>
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name or ADM no" className="w-full px-4 py-2 mb-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none" />
            <select id="st-student" value={studentId} onChange={(e) => setStudentId(e.target.value)} className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-700 outline-none">
              <option value="">-- Choose a student ({shown.length}) --</option>
              {shown.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.admissionNumber})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="st-from">From</label>
            <input id="st-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="st-to">To</label>
            <input id="st-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl" />
          </div>
        </div>

        {error && <div className="mb-4 p-3 bg-red-50 text-red-600 rounded-lg text-sm font-medium" role="alert">{error}</div>}

        {!studentId ? (
          <div className="text-center py-12 text-slate-500">Choose a student to see their statement.</div>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-500">
            <Loader2 className="w-8 h-8 animate-spin mb-4" />
            <p className="text-sm font-medium">Generating statement...</p>
          </div>
        ) : statement?.student ? (
          <>
            <div className="hidden print:block mb-4">
              <h2 className="text-xl font-bold">Statement of Account</h2>
              <p>{statement.student.name} ({statement.student.admissionNumber}){from || to ? ` · ${from || "start"} to ${to || "today"}` : ""}</p>
            </div>
            {statement.lines.length === 0 && !from ? (
              <div className="text-center py-12 bg-slate-50 rounded-xl border border-slate-100 text-slate-500">
                <FileSpreadsheet className="w-12 h-12 mx-auto mb-3 opacity-20" />
                <p className="font-medium">No transactions found for this student.</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                <table className="w-full text-left border-collapse" data-testid="statement-table">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200/80 text-sm font-bold text-slate-700">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3 text-right">Debit</th>
                      <th className="px-4 py-3 text-right">Credit</th>
                      <th className="px-4 py-3 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {from && (
                      <tr className="bg-slate-50/60">
                        <td className="px-4 py-3 text-slate-600">{new Date(from).toLocaleDateString("en-GB")}</td>
                        <td colSpan={4} className="px-4 py-3 font-semibold text-slate-600">Opening balance</td>
                        <td className="px-4 py-3 text-right font-bold">{money(statement.opening)}</td>
                      </tr>
                    )}
                    {statement.lines.map((t) => (
                      <tr key={t.id} data-type={t.type}>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{new Date(t.date).toLocaleDateString("en-GB")}</td>
                        <td className="px-4 py-3 text-slate-600 font-medium">{t.ref}</td>
                        <td className="px-4 py-3 text-slate-600">
                          <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-semibold mr-2 ${typeStyle[t.type] ?? ""}`}>{t.type}</span>
                          {t.description}
                        </td>
                        <td className="px-4 py-3 text-right font-medium">{t.debit > 0 ? money(t.debit) : "-"}</td>
                        <td className="px-4 py-3 text-right font-medium">{t.credit > 0 ? money(t.credit) : "-"}</td>
                        <td className={`px-4 py-3 text-right font-bold ${t.balance > 0 ? "text-rose-600" : "text-emerald-600"}`}>{money(t.balance)}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 border-t-2 border-slate-200">
                      <td colSpan={5} className="px-4 py-4 font-bold text-slate-700 text-right">Closing balance:</td>
                      <td className={`px-4 py-4 text-right font-black ${statement.closing > 0 ? "text-rose-600" : "text-emerald-600"}`} data-testid="closing">{money(statement.closing)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-xs text-slate-500" data-testid="statement-check">
              Invoice balances due KSh {money(statement.invoiceBalanceDue)}
              {statement.unallocatedCredit ? ` less unallocated credit KSh ${money(statement.unallocatedCredit)}` : ""}.
              {statement.corrections ? ` ${statement.corrections} invoice(s) have receipts that do not match their recorded amount paid (see CORRECTION lines).` : ""}
            </p>
          </>
        ) : (
          <div className="text-center py-12 text-slate-500">Student not found.</div>
        )}
      </div>
    </div>
  );
}
