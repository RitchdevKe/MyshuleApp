"use client";

import React, { useState } from "react";
import { RefreshCcw, Search, ScanLine, Clock, AlertCircle, CheckCircle2, BookOpen, XCircle } from "lucide-react";
import { checkoutBook, checkinBook, markLoanLost, getCirculationData, type CirculationData } from "./actions";

function isoDay(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function CirculationClient({ initialData }: { initialData: CirculationData }) {
  const [data, setData] = useState(initialData);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [selectedBook, setSelectedBook] = useState("");
  const [selectedMember, setSelectedMember] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(""), 4000); };

  const reload = async () => setData(await getCirculationData());

  const openCheckout = () => {
    setError("");
    setSelectedBook("");
    setSelectedMember("");
    setDueDate(isoDay(new Date(Date.now() + 14 * 86400000)));
    setIsCheckoutModalOpen(true);
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBook) return setError("Select a book.");
    if (!selectedMember) return setError("Select a member.");
    if (!dueDate) return setError("Select a due date.");
    setError("");
    setIsLoading(true);
    try {
      const res = await checkoutBook({ bookId: selectedBook, memberId: selectedMember, dueDate });
      if (!res.success) { setError(res.error); return; }
      setIsCheckoutModalOpen(false);
      flash("Book issued.");
      await reload();
    } finally {
      setIsLoading(false);
    }
  };

  const handleCheckin = async (id: string) => {
    setBusyId(id);
    try {
      const res = await checkinBook(id);
      if (!res.success) { alert(res.error); return; }
      flash("Book returned.");
      await reload();
    } finally { setBusyId(null); }
  };

  const handleLost = async (id: string) => {
    if (!confirm("Mark this copy as lost? The loan is closed and the book loses one copy.")) return;
    setBusyId(id);
    try {
      const res = await markLoanLost(id);
      if (!res.success) { alert(res.error); return; }
      flash("Loan marked as lost.");
      await reload();
    } finally { setBusyId(null); }
  };

  const { circulations, books, members } = data;
  const checkedOutCount = circulations.filter((c) => c.status === "ISSUED" || c.status === "OVERDUE").length;
  const overdueCount = circulations.filter((c) => c.status === "OVERDUE").length;
  const q = search.trim().toLowerCase();
  const filtered = circulations.filter((c) =>
    (statusFilter === "All" || c.status === statusFilter) &&
    (!q || c.bookTitle.toLowerCase().includes(q) || c.memberName.toLowerCase().includes(q) || c.admissionNumber.toLowerCase().includes(q) || c.id.startsWith(q))
  );
  const daysLate = (due: string) => Math.max(0, Math.floor((Date.now() - new Date(due).getTime()) / 86400000));

  return (
    <div className="space-y-6">
      {notice && <div role="status" className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 text-sm font-bold">{notice}</div>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white/80 backdrop-blur-xl p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl"><BookOpen className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Currently Checked Out</p>
            <h3 className="text-2xl font-black text-slate-800">{checkedOutCount}</h3>
          </div>
        </div>
        <div className="bg-white/80 backdrop-blur-xl p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl"><AlertCircle className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-medium text-slate-500">Overdue Items</p>
            <h3 className="text-2xl font-black text-slate-800">{overdueCount}</h3>
          </div>
        </div>
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl hidden md:block"><RefreshCcw className="w-6 h-6" /></div>
            <div>
              <h2 className="text-lg font-black text-slate-800">Book Circulation</h2>
              <p className="text-sm font-medium text-slate-500">Track check-outs, returns, and overdue library items.</p>
            </div>
          </div>
          <button onClick={openCheckout} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20">
            <ScanLine className="w-4 h-4" /> Check Out
          </button>
        </div>

        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by book, member, adm. no..." className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-900 cursor-pointer">
            <option value="All">All Statuses</option>
            <option value="ISSUED">Issued</option>
            <option value="OVERDUE">Overdue</option>
            <option value="RETURNED">Returned</option>
            <option value="LOST">Lost</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Book & ID</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Member</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Dates</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((circ) => (
                <tr key={circ.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-4 px-6">
                    <span className="font-bold text-slate-800 text-sm leading-tight block mb-1">{circ.bookTitle}</span>
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider bg-slate-100 px-1.5 py-0.5 rounded">{circ.id.slice(0, 8)}</span>
                    {circ.issuedBy && <span className="block text-[10px] text-slate-400 mt-1">Issued by {circ.issuedBy}</span>}
                  </td>
                  <td className="py-4 px-6">
                    <p className="font-bold text-primary-700 text-sm">{circ.memberName}</p>
                    <p className="text-[11px] text-slate-500">{circ.admissionNumber}</p>
                  </td>
                  <td className="py-4 px-6">
                    <div className="text-xs space-y-1">
                      <div className="flex justify-between w-40"><span className="text-slate-500">Out:</span><span className="font-medium text-slate-700">{new Date(circ.issueDate).toLocaleDateString()}</span></div>
                      <div className="flex justify-between w-40"><span className="text-slate-500">Due:</span><span className={`font-bold ${circ.status === "OVERDUE" ? "text-rose-600" : "text-slate-700"}`}>{new Date(circ.dueDate).toLocaleDateString()}</span></div>
                      {circ.returnDate && <div className="flex justify-between w-40"><span className="text-slate-500">Returned:</span><span className="font-medium text-slate-700">{new Date(circ.returnDate).toLocaleDateString()}</span></div>}
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-black uppercase tracking-wider rounded-lg ${
                      circ.status === "ISSUED" ? "bg-blue-50 text-blue-600" : circ.status === "OVERDUE" || circ.status === "LOST" ? "bg-rose-50 text-rose-600" : "bg-slate-100 text-slate-600"
                    }`}>
                      {circ.status === "ISSUED" && <Clock className="w-3.5 h-3.5" />}
                      {circ.status === "OVERDUE" && <AlertCircle className="w-3.5 h-3.5" />}
                      {circ.status === "RETURNED" && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {circ.status === "LOST" && <XCircle className="w-3.5 h-3.5" />}
                      {circ.status}
                    </span>
                    {circ.status === "OVERDUE" && <p className="text-[11px] font-bold text-rose-500 mt-1">{daysLate(circ.dueDate)} day(s) late</p>}
                  </td>
                  <td className="py-4 px-6 text-right">
                    {(circ.status === "ISSUED" || circ.status === "OVERDUE") && (
                      <div className="flex justify-end gap-2">
                        <button disabled={busyId === circ.id} onClick={() => handleCheckin(circ.id)} className="text-xs font-bold text-white bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50">
                          {busyId === circ.id ? "Saving..." : "Check In"}
                        </button>
                        <button disabled={busyId === circ.id} onClick={() => handleLost(circ.id)} className="text-xs font-bold text-rose-600 border border-rose-200 hover:bg-rose-50 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50">
                          Lost
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500 text-sm">
                    {circulations.length === 0 ? "No books have been issued yet. Click \"Check Out\" to issue one." : "No loans match your search."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isCheckoutModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-xl border border-slate-200">
            <h3 className="text-xl font-black text-slate-800 mb-4">Check Out Book</h3>
            <form onSubmit={handleCheckout} className="space-y-4">
              {error && <div role="alert" className="p-3 bg-rose-50 text-rose-600 rounded-xl text-sm font-bold">{error}</div>}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Book</label>
                <select value={selectedBook} onChange={(e) => setSelectedBook(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900">
                  <option value="">Select a book...</option>
                  {books.map((b) => (
                    <option key={b.id} value={b.id} disabled={b.available <= 0}>
                      {b.title} ({b.available > 0 ? `${b.available} of ${b.copies} available` : b.status === "LOST" || b.status === "MAINTENANCE" ? b.status.toLowerCase() : "none available"})
                    </option>
                  ))}
                </select>
                {books.length === 0 && <p className="text-xs text-slate-500 mt-1">No books in the catalogue yet.</p>}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Member (Student)</label>
                <select value={selectedMember} onChange={(e) => setSelectedMember(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900">
                  <option value="">Select a member...</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id} disabled={m.onLoan >= m.maxBooks}>
                      {m.name} ({m.admissionNumber}) - {m.onLoan}/{m.maxBooks} books
                    </option>
                  ))}
                </select>
                {members.length === 0 && <p className="text-xs text-slate-500 mt-1">No active members. Add students on the Members tab first.</p>}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Due Date</label>
                <input type="date" min={isoDay(new Date())} value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setIsCheckoutModalOpen(false)} className="flex-1 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl font-bold text-sm transition-all">Cancel</button>
                <button type="submit" disabled={isLoading} className="flex-1 px-4 py-2.5 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20 disabled:opacity-70">
                  {isLoading ? "Saving..." : "Check Out"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
