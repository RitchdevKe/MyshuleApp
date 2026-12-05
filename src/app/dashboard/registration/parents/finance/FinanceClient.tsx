"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Search, Printer, MessageSquare, MoreHorizontal, FileText, ChevronLeft, ChevronRight, DollarSign, Wallet, ArrowUpRight, CheckCircle2, Sparkles, GraduationCap, X } from "lucide-react";
import { recordPayment } from "@/app/actions/finance";

type Invoice = {
  id: string;
  invoiceNumber: string;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: string;
  dueDate: string;
  issueDate: string;
  studentName: string;
};

type ParentFinance = {
  id: string;
  parentName: string;
  phone: string;
  linkedStudents: { name: string; isSponsor: boolean; responsible: boolean }[];
  responsibility: string;
  balance: number;
  lastStatement: string;
  status: "Cleared" | "Pending" | "Overdue";
  invoices: Invoice[];
};

type Props = {
  data: ParentFinance[];
  kpis: {
    totalOutstanding: number;
    clearedAccounts: number;
    pendingAccounts: number;
    overdueAccounts: number;
  };
};

const STATUS_FILTERS = ["All", "Overdue", "Pending", "Cleared"] as const;
const PAGE_SIZE = 20;
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export default function FinanceClient({ data, kpis }: Props) {
  const [rows, setRows] = useState(data);
  useEffect(() => { setRows(data); }, [data]);
  const [search, setSearch] = useState("");
  const [statusF, setStatusF] = useState<(typeof STATUS_FILTERS)[number]>("All");
  const [page, setPage] = useState(1);
  const [payError, setPayError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedParent, setSelectedParent] = useState<ParentFinance | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [isPending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(m =>
      (statusF === "All" || m.status === statusF) &&
      (!q || m.parentName.toLowerCase().includes(q) || m.phone.includes(q) || m.linkedStudents.some(s => s.name.toLowerCase().includes(q))));
  }, [rows, search, statusF]);
  useEffect(() => { setPage(1); }, [search, statusF]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const printStatement = (p: ParentFinance) => {
    const w = window.open("", "_blank", "width=800,height=900");
    if (!w) { alert("Allow pop-ups to print the statement."); return; }
    const money = (n: number) => formatCurrency(n);
    w.document.write(`<!DOCTYPE html><html><head><title>Fee statement - ${esc(p.parentName)}</title>
      <style>body{font-family:system-ui,sans-serif;padding:32px;color:#0f172a}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:13px}th,td{border-bottom:1px solid #e2e8f0;padding:8px;text-align:left}th{background:#f8fafc}.r{text-align:right}.tot{font-weight:700;font-size:15px;margin-top:16px}</style>
      </head><body><h1>Fee statement</h1><p>${esc(p.parentName)} · ${esc(p.phone)}<br/>Printed ${new Date().toLocaleDateString("en-KE")}</p>
      <table><thead><tr><th>Invoice</th><th>Student</th><th>Issued</th><th>Due</th><th class="r">Total</th><th class="r">Paid</th><th class="r">Balance</th></tr></thead><tbody>
      ${p.invoices.map(i => `<tr><td>${esc(i.invoiceNumber)}</td><td>${esc(i.studentName)}</td><td>${new Date(i.issueDate).toLocaleDateString("en-KE")}</td><td>${new Date(i.dueDate).toLocaleDateString("en-KE")}</td><td class="r">${money(i.totalAmount)}</td><td class="r">${money(i.amountPaid)}</td><td class="r">${money(i.balanceDue)}</td></tr>`).join("") || '<tr><td colspan="7">No invoices.</td></tr>'}
      </tbody></table><p class="tot">Balance due: ${money(p.balance)}</p><script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES' }).format(amount);
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setPayError("");
    startTransition(async () => {
      const res = await recordPayment({
        invoiceId: selectedInvoice.id,
        amount: parseFloat(paymentAmount),
        paymentMethod: paymentMethod as any,
      });
      if (!res.success) { setPayError(res.error || "Failed to record the payment."); return; }
      // The same invoice can appear under several parents (shared responsibility); update them all.
      const now = new Date();
      const apply = (p: ParentFinance): ParentFinance => {
        if (!p.invoices.some(i => i.id === selectedInvoice.id)) return p;
        const invoices = p.invoices.map(i => i.id === selectedInvoice.id
          ? { ...i, amountPaid: res.amountPaid!, balanceDue: res.balanceDue!, status: res.balanceDue! <= 0 ? "PAID" : "PARTIALLY_PAID" }
          : i);
        const balance = invoices.reduce((t, i) => t + Math.max(0, i.balanceDue), 0);
        const overdue = invoices.some(i => i.balanceDue > 0 && new Date(i.dueDate) < now);
        return { ...p, invoices, balance, status: balance <= 0 ? "Cleared" : overdue ? "Overdue" : "Pending" };
      };
      setRows(prev => prev.map(apply));
      if (selectedParent) setSelectedParent(apply(selectedParent));
      setPaymentModalOpen(false);
      setPaymentAmount("");
      setNotice(`Payment recorded. Receipt ${res.receiptNumber}.`);
      setTimeout(() => setNotice(""), 6000);
    });
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Outstanding", value: formatCurrency(kpis.totalOutstanding), icon: DollarSign,    color: "from-rose-500 to-rose-700" },
          { label: "Cleared Accounts",  value: kpis.clearedAccounts.toString(),      icon: CheckCircle2,  color: "from-emerald-500 to-teal-600" },
          { label: "Pending Accounts",  value: kpis.pendingAccounts.toString(),       icon: Wallet,        color: "from-amber-500 to-orange-500" },
          { label: "Overdue Accounts",  value: kpis.overdueAccounts.toString(),     icon: FileText,      color: "from-primary-600 to-primary-800" },
        ].map(c => {
          const Icon = c.icon;
          return (
            <div key={c.label} className={`bg-gradient-to-br ${c.color} rounded-2xl p-4 text-white shadow-md flex items-center gap-3 relative overflow-hidden group`}>
              <div className="absolute top-0 right-0 -mt-2 -mr-2 w-16 h-16 bg-white/10 rounded-full blur-xl group-hover:scale-150 transition-transform duration-700"></div>
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0 relative z-10">
                <Icon className="w-5 h-5 text-white" />
              </div>
              <div className="relative z-10">
                <p className="text-xl font-black leading-tight">{c.value}</p>
                <p className="text-xs font-bold text-white/80">{c.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main card */}
      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[500px]">

        {/* Toolbar */}
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search parent, phone or student..."
              aria-label="Search parents, phones or students"
              className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400 transition-all w-64 placeholder:text-slate-400"
            />
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {STATUS_FILTERS.map(f => (
              <button key={f} onClick={() => setStatusF(f)} aria-pressed={statusF === f}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${statusF === f ? "bg-primary-900 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {f}
              </button>
            ))}
          </div>
          <Link href="/dashboard/registration/parents/communication" className="flex items-center gap-2 px-3 py-2 text-sm font-bold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-sm transition-colors">
            <MessageSquare className="w-4 h-4" /> Send Reminders
          </Link>
        </div>

        {notice && <div role="status" className="mx-5 my-3 px-4 py-2.5 rounded-xl text-sm font-bold border bg-emerald-50 text-emerald-700 border-emerald-200">{notice}</div>}

        {/* Table */}
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Account</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Linked Students</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Fee Responsibility</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Current Balance</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Last Statement</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((row) => {
                const isCleared = row.status === 'Cleared';
                const isOverdue = row.status === 'Overdue';

                return (
                  <tr key={row.id} className="hover:bg-primary-50/40 border-l-4 border-transparent hover:border-l-secondary-500 transition-all group">
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-800">{row.parentName}</div>
                      <div className="text-[10px] font-bold text-slate-500 mt-0.5">{row.phone}</div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-col gap-1">
                        {row.linkedStudents.map((s, j) => (
                          <span key={j} className="flex items-center gap-1 text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-lg w-fit">
                            <GraduationCap className="w-2.5 h-2.5" /> {s.name} {s.isSponsor ? "(pays fees)" : ""}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-black border bg-primary-50 border-primary-100 text-primary-700">
                        {row.responsibility}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-col items-start gap-1">
                        <span className={`font-black ${isOverdue ? 'text-rose-600' : isCleared ? 'text-emerald-600' : 'text-slate-700'}`}>
                          {formatCurrency(row.balance)}
                        </span>
                        <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${
                          isCleared ? 'bg-emerald-50 text-emerald-700' : 
                          isOverdue ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                        }`}>
                          {row.status}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-4 font-bold text-slate-600">
                      {row.lastStatement}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button onClick={() => setSelectedParent(row)} aria-label={`Fee details for ${row.parentName}`} className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          
          {filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Sparkles className="w-12 h-12 mb-3 opacity-20" />
              <p className="font-bold text-lg text-slate-500">No accounts found</p>
            </div>
          )}
        </div>

        {/* Pagination */}
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60 mt-auto">
          <span className="font-bold">Showing <span className="text-primary-900">{visible.length}</span> of {filtered.length} accounts</span>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="flex items-center gap-1 px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <span className="px-3 font-black text-primary-900">{page} / {pages}</span>
            <button onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={page >= pages} className="flex items-center gap-1 px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Modal for Parent Details */}
      {selectedParent && !paymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-xl font-black text-slate-800">{selectedParent.parentName} - Financial Details</h2>
                <p className="text-sm font-bold text-slate-500">{selectedParent.phone} · {selectedParent.responsibility}</p>
              </div>
              <button onClick={() => setSelectedParent(null)} aria-label="Close" className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <p className="text-xs font-bold text-slate-500 mb-1">Total Outstanding Balance</p>
                  <p className={`text-2xl font-black ${selectedParent.balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatCurrency(selectedParent.balance)}
                  </p>
                </div>
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <p className="text-xs font-bold text-slate-500 mb-1">Account Status</p>
                  <p className="text-xl font-black text-slate-800">{selectedParent.status}</p>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 mb-3 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-primary-600" /> Invoices
                </h3>
                {selectedParent.invoices.length > 0 ? (
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3 font-bold text-slate-600">Invoice #</th>
                          <th className="px-4 py-3 font-bold text-slate-600">Student</th>
                          <th className="px-4 py-3 font-bold text-slate-600">Due Date</th>
                          <th className="px-4 py-3 font-bold text-slate-600">Total</th>
                          <th className="px-4 py-3 font-bold text-slate-600">Paid</th>
                          <th className="px-4 py-3 font-bold text-slate-600">Balance</th>
                          <th className="px-4 py-3 font-bold text-slate-600">Status</th>
                          <th className="px-4 py-3 font-bold text-slate-600 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedParent.invoices.map(inv => (
                          <tr key={inv.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-bold text-slate-800">{inv.invoiceNumber}</td>
                            <td className="px-4 py-3 text-slate-600">{inv.studentName}</td>
                            <td className="px-4 py-3 text-slate-600">{new Date(inv.dueDate).toLocaleDateString()}</td>
                            <td className="px-4 py-3 font-bold text-slate-800">{formatCurrency(inv.totalAmount)}</td>
                            <td className="px-4 py-3 text-emerald-600 font-bold">{formatCurrency(inv.amountPaid)}</td>
                            <td className="px-4 py-3 text-rose-600 font-bold">{formatCurrency(inv.balanceDue)}</td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-1 text-[10px] font-black uppercase rounded ${
                                inv.status === 'PAID' ? 'bg-emerald-100 text-emerald-700' :
                                inv.status === 'UNPAID' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                              }`}>
                                {inv.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                               <button 
                                 disabled={inv.balanceDue <= 0}
                                 aria-label={`Pay ${inv.invoiceNumber}`}
                                 onClick={() => {
                                   setSelectedInvoice(inv);
                                   setPaymentAmount(inv.balanceDue.toString());
                                   setPayError("");
                                   setPaymentModalOpen(true);
                                 }} 
                                 className="px-3 py-1.5 text-xs font-bold text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-50 transition-colors">
                                 Pay
                               </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 italic">No invoices for children this parent pays fees for.</p>
                )}
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
              <button onClick={() => printStatement(selectedParent)} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-sm transition-colors">
                <Printer className="w-4 h-4" /> Print Statement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {paymentModalOpen && selectedInvoice && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
           <div className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                 <h3 className="font-black text-slate-800">Record Payment</h3>
                 <button onClick={() => setPaymentModalOpen(false)} aria-label="Close payment form" className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors">
                   <X className="w-5 h-5" />
                 </button>
              </div>
              <form onSubmit={handleRecordPayment} className="p-6 space-y-4">
                 {payError && <p role="alert" className="text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{payError}</p>}
                 <div>
                   <p className="text-sm font-bold text-slate-700 mb-2">Invoice: {selectedInvoice.invoiceNumber}</p>
                   <p className="text-sm text-slate-500 mb-4">Balance Due: {formatCurrency(selectedInvoice.balanceDue)}</p>
                 </div>
                 
                 <div>
                   <label htmlFor="pay-amount" className="block text-xs font-bold text-slate-700 mb-1">Amount to Pay</label>
                   <div className="relative">
                     <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-bold">KES</span>
                     <input
                       id="pay-amount"
                       type="number"
                       step="0.01"
                       required
                       min="1"
                       max={selectedInvoice.balanceDue}
                       value={paymentAmount}
                       onChange={e => setPaymentAmount(e.target.value)}
                       className="w-full pl-12 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 font-bold"
                     />
                   </div>
                 </div>

                 <div>
                   <label htmlFor="pay-method" className="block text-xs font-bold text-slate-700 mb-1">Payment Method</label>
                   <select
                     id="pay-method"
                     value={paymentMethod}
                     onChange={e => setPaymentMethod(e.target.value)}
                     className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 font-bold"
                   >
                     <option value="CASH">Cash</option>
                     <option value="BANK_TRANSFER">Bank Transfer</option>
                     <option value="MOBILE_MONEY">Mobile Money</option>
                     <option value="CREDIT_CARD">Credit Card</option>
                     <option value="CHEQUE">Cheque</option>
                   </select>
                 </div>

                 <div className="pt-4 flex justify-end gap-3">
                   <button 
                     type="button" 
                     onClick={() => setPaymentModalOpen(false)}
                     className="px-4 py-2 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                   >
                     Cancel
                   </button>
                   <button 
                     type="submit"
                     disabled={isPending}
                     className="px-4 py-2 text-sm font-black text-white bg-primary-600 hover:bg-primary-700 rounded-xl shadow-md disabled:opacity-50 transition-colors"
                   >
                     {isPending ? "Recording..." : "Confirm Payment"}
                   </button>
                 </div>
              </form>
           </div>
        </div>
      )}
    </div>
  );
}
