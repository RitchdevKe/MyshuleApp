"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, ArrowDownLeft, Smartphone, SplitSquareHorizontal, CreditCard, Banknote, Plus, X, Printer, Eye, Undo2 } from "lucide-react";
import type { PaymentMethod } from "@prisma/client";
import {
  createPayment, getPaymentStats, getReceipt, getStudentInvoices, listPayments, reversePayment, searchStudents,
  type PaymentFilters, type PaymentRow,
} from "./actions";

type Stats = Awaited<ReturnType<typeof getPaymentStats>>;
type Receipt = NonNullable<Awaited<ReturnType<typeof getReceipt>>>;
type StudentHit = Awaited<ReturnType<typeof searchStudents>>[number];
type OpenInvoice = Awaited<ReturnType<typeof getStudentInvoices>>[number];

const METHOD_LABEL: Record<string, string> = {
  CASH: "Cash", MOBILE_MONEY: "M-Pesa", BANK_TRANSFER: "Bank transfer", CREDIT_CARD: "Card", CHEQUE: "Cheque",
};
const NEEDS_REF = ["MOBILE_MONEY", "BANK_TRANSFER", "CHEQUE"];
const money = (n: number) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES" }).format(n || 0);
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function channelIcon(method: string) {
  if (method === "MOBILE_MONEY") return Smartphone;
  if (method === "BANK_TRANSFER" || method === "CREDIT_CARD") return CreditCard;
  return Banknote;
}

export function printReceipt(r: Receipt) {
  const w = window.open("", "_blank", "width=720,height=900");
  if (!w) { alert("Allow pop-ups to print the receipt."); return; }
  const lines = r.lines.map((l) => `<tr><td>${esc(l.receiptNumber)}</td><td>${esc(l.invoiceNumber ?? "Credit (unallocated)")}</td><td>${esc(l.status)}</td><td class="r">${esc(money(l.amount))}</td></tr>`).join("");
  w.document.write(`<!DOCTYPE html><html><head><title>Receipt ${esc(r.receiptNumber)}</title><style>
    body{font-family:Arial,sans-serif;margin:32px;color:#0f172a} h1{margin:0;font-size:22px} .muted{color:#64748b;font-size:12px}
    table{width:100%;border-collapse:collapse;margin-top:16px;font-size:13px} th,td{border-bottom:1px solid #e2e8f0;padding:6px;text-align:left} .r{text-align:right}
    .tot{font-size:18px;font-weight:bold;text-align:right;margin-top:12px} .rev{color:#b91c1c;font-weight:bold;font-size:20px;border:2px solid #b91c1c;display:inline-block;padding:4px 10px;margin-top:8px}
    dl{display:grid;grid-template-columns:160px 1fr;gap:4px 12px;font-size:13px;margin-top:16px} dt{color:#64748b}
  </style></head><body>
  <h1>${esc(r.school)}</h1><div class="muted">${esc(r.address)}${r.motto ? ` &middot; ${esc(r.motto)}` : ""}</div>
  <h2 style="margin-top:20px">Official Receipt ${esc(r.receiptNumber)}</h2>${r.reversed ? '<div class="rev">REVERSED</div>' : ""}
  <dl><dt>Date</dt><dd>${esc(new Date(r.paymentDate).toLocaleString("en-KE"))}</dd>
  <dt>Received from</dt><dd>${esc(r.studentName ? `${r.studentName} (${r.admissionNumber})` : "Unidentified payer")}</dd>
  <dt>Method</dt><dd>${esc(METHOD_LABEL[r.paymentMethod] ?? r.paymentMethod)}${r.referenceNumber ? ` &middot; Ref ${esc(r.referenceNumber)}` : ""}</dd>
  <dt>Received by</dt><dd>${esc(r.recordedBy)}</dd>${r.notes ? `<dt>Notes</dt><dd>${esc(r.notes)}</dd>` : ""}</dl>
  <table><thead><tr><th>Line</th><th>Applied to</th><th>Status</th><th class="r">Amount</th></tr></thead><tbody>${lines}</tbody></table>
  <p class="tot">Total received: ${esc(money(r.total))}</p>
  ${r.outstanding !== null ? `<p class="r">Outstanding fee balance after this receipt: <b>${esc(money(r.outstanding))}</b></p>` : ""}
  <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}

export default function PaymentsClient({ initial, stats: initialStats }: { initial: { rows: PaymentRow[]; total: number; limit: number }; stats: Stats }) {
  const router = useRouter();
  const params = useSearchParams();
  const [list, setList] = useState(initial);
  const [stats, setStats] = useState(initialStats);
  const [filters, setFilters] = useState<PaymentFilters>({ q: "", method: "", status: "", from: "", to: "" });
  const [loadingList, setLoadingList] = useState(false);
  const [notice, setNotice] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const firstRun = useRef(true);

  // "Receive Payment" in the Collections header links here with ?new=1.
  useEffect(() => {
    if (params.get("new") === "1") {
      setModalOpen(true);
      router.replace("/dashboard/finance/collections/payments-receipts");
    }
  }, [params, router]);

  const reload = async (f = filters) => {
    setLoadingList(true);
    try {
      const [l, s] = await Promise.all([listPayments(f), getPaymentStats()]);
      setList(l);
      setStats(s);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    const t = setTimeout(() => reload(filters), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  const openReceipt = async (receiptNumber: string) => {
    setReceiptLoading(true);
    try {
      const r = await getReceipt(receiptNumber);
      if (!r) { setNotice("Receipt not found."); return; }
      setReceipt(r);
    } finally {
      setReceiptLoading(false);
    }
  };

  const setF = (k: keyof PaymentFilters, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const anyFilter = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-slate-800">Payments & Receipts</h2>
        <button onClick={() => setModalOpen(true)} className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 text-white rounded-xl font-bold text-sm hover:bg-primary-700 transition-all shadow-sm">
          <Plus className="w-4 h-4" /> Receive Payment
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex justify-between items-center" role="status">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard icon={ArrowDownLeft} tone="bg-primary-100 text-primary-600" label="Collected today" value={money(stats.todaysCollections)} sub={`${stats.todaysCount} receipt line(s)`} />
        <StatCard icon={Smartphone} tone="bg-secondary-100 text-secondary-600" label="M-Pesa this month" value={money(stats.mpesaMonth)} />
        <StatCard icon={SplitSquareHorizontal} tone="bg-amber-100 text-amber-600" label="Unallocated credit" value={money(stats.unallocatedFunds)} sub={`${stats.unallocatedCount} payment(s) to allocate`} />
      </div>

      <div className="bg-white/80 backdrop-blur-lg rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100/80 flex flex-col lg:flex-row justify-between gap-3 bg-slate-50/50">
          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" placeholder="Receipt, student, adm no, reference, invoice..." value={filters.q} onChange={(e) => setF("q", e.target.value)}
              className="w-full pl-11 pr-4 py-2.5 bg-white border border-slate-200/80 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900 font-medium shadow-sm" />
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <select aria-label="Channel" value={filters.method} onChange={(e) => setF("method", e.target.value)} className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold">
              <option value="">Channel: All</option>
              {Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="Status" value={filters.status} onChange={(e) => setF("status", e.target.value)} className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold">
              <option value="">Status: All</option>
              {["ALLOCATED", "UNALLOCATED", "REFUNDED", "REVERSED"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input aria-label="From date" type="date" value={filters.from} onChange={(e) => setF("from", e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm" />
            <span className="text-slate-400 text-sm">to</span>
            <input aria-label="To date" type="date" value={filters.to} onChange={(e) => setF("to", e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm" />
            {anyFilter && <button onClick={() => setFilters({ q: "", method: "", status: "", from: "", to: "" })} className="px-3 py-2 text-sm font-bold text-slate-500 hover:text-slate-800">Clear</button>}
          </div>
        </div>
        <div className="px-5 py-2 text-xs font-semibold text-slate-500 border-b border-slate-100">
          {loadingList ? "Loading..." : list.total > list.rows.length ? `Showing the latest ${list.rows.length} of ${list.total.toLocaleString()} payments. Narrow the filters to see others.` : `${list.total.toLocaleString()} payment(s)`}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-500 font-black">
                <th className="p-4 pl-6">Receipt No.</th>
                <th className="p-4">Date</th>
                <th className="p-4">Student</th>
                <th className="p-4">Channel & Ref</th>
                <th className="p-4">Applied to</th>
                <th className="p-4 text-right">Amount</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4">Recorded by</th>
                <th className="p-4"></th>
              </tr>
            </thead>
            <tbody className="text-sm font-medium text-slate-700 divide-y divide-slate-100/80">
              {list.rows.length === 0 && (
                <tr><td colSpan={9} className="p-8 text-center text-slate-500">{anyFilter ? "No payments match these filters." : "No payments recorded yet."}</td></tr>
              )}
              {list.rows.map((row) => {
                const Icon = channelIcon(row.paymentMethod);
                return (
                  <tr key={row.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="p-4 pl-6 font-bold text-primary-900 whitespace-nowrap">{row.receiptNumber}</td>
                    <td className="p-4 text-slate-500 font-semibold whitespace-nowrap">{new Date(row.paymentDate).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td className="p-4">
                      {row.studentName ? (<div className="flex flex-col"><span className="font-bold text-slate-800">{row.studentName}</span><span className="text-xs text-slate-400">{row.admissionNumber}</span></div>) : <span className="text-slate-400">Unidentified</span>}
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500"><Icon className="w-4 h-4" /></div>
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-700 leading-tight">{METHOD_LABEL[row.paymentMethod] ?? row.paymentMethod}</span>
                          <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">{row.referenceNumber || "-"}</span>
                        </div>
                      </div>
                    </td>
                    <td className="p-4 text-slate-600">{row.invoiceNumber ?? <span className="text-amber-600 font-semibold">Credit</span>}</td>
                    <td className="p-4 text-right font-black text-slate-800 whitespace-nowrap">
                      {money(row.amount)}
                      {row.refunded > 0 && <div className="text-[11px] font-semibold text-rose-500">refunded {money(row.refunded)}</div>}
                    </td>
                    <td className="p-4 text-center"><StatusPill status={row.status} /></td>
                    <td className="p-4 text-slate-500 text-xs">{row.recordedBy}</td>
                    <td className="p-4">
                      <button onClick={() => openReceipt(row.receiptBase)} disabled={receiptLoading} className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-primary-700 bg-primary-50 rounded-lg hover:bg-primary-100 disabled:opacity-50">
                        <Eye className="w-3.5 h-3.5" /> Receipt
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <ReceiveModal
          onClose={() => setModalOpen(false)}
          onSaved={async (receiptNumber, msg) => {
            setModalOpen(false);
            setNotice(msg);
            await Promise.all([reload(), openReceipt(receiptNumber)]);
          }}
        />
      )}

      {receipt && (
        <ReceiptModal
          receipt={receipt}
          onClose={() => setReceipt(null)}
          onReversed={async (msg) => {
            setNotice(msg);
            const r = await getReceipt(receipt.receiptNumber);
            setReceipt(r);
            await reload();
          }}
        />
      )}
    </div>
  );
}

function StatCard({ icon: Icon, tone, label, value, sub }: { icon: React.ElementType; tone: string; label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white/60 backdrop-blur-md p-5 rounded-3xl border border-white/80 shadow-sm flex items-center gap-4">
      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${tone}`}><Icon className="w-6 h-6" /></div>
      <div>
        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{label}</p>
        <p className="text-2xl font-black text-slate-800">{value}</p>
        {sub && <p className="text-xs text-slate-400 font-semibold">{sub}</p>}
      </div>
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const tone =
    status === "ALLOCATED" ? "bg-emerald-50 text-emerald-600 border-emerald-200" :
    status === "UNALLOCATED" ? "bg-amber-50 text-amber-600 border-amber-200" :
    status === "REVERSED" ? "bg-rose-50 text-rose-600 border-rose-200" :
    "bg-slate-100 text-slate-600 border-slate-200";
  return <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider border ${tone}`}>{status}</span>;
}

function ReceiveModal({ onClose, onSaved }: { onClose: () => void; onSaved: (receiptNumber: string, msg: string) => void }) {
  const [studentQuery, setStudentQuery] = useState("");
  const [hits, setHits] = useState<StudentHit[]>([]);
  const [student, setStudent] = useState<StudentHit | null>(null);
  const [invoices, setInvoices] = useState<OpenInvoice[]>([]);
  const [invoiceId, setInvoiceId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(todayStr());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (student || studentQuery.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => setHits(await searchStudents(studentQuery)), 300);
    return () => clearTimeout(t);
  }, [studentQuery, student]);

  useEffect(() => {
    setInvoiceId("");
    setInvoices([]);
    if (student) getStudentInvoices(student.id).then(setInvoices);
  }, [student]);

  const amt = Number(amount);
  const target = invoiceId ? invoices.filter((i) => i.id === invoiceId) : invoices;
  const due = target.reduce((s, i) => s + i.balanceDue, 0);
  const credit = amt > 0 ? Math.max(0, Math.round((amt - due) * 100) / 100) : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!(amt > 0)) return setError("Enter an amount greater than zero.");
    if (NEEDS_REF.includes(method) && !reference.trim()) return setError(method === "MOBILE_MONEY" ? "Enter the M-Pesa transaction code." : method === "CHEQUE" ? "Enter the cheque number." : "Enter the bank reference.");
    if (!student && !confirm("No student selected. Save this as an unidentified payment to allocate later?")) return;
    setSaving(true);
    try {
      const res = await createPayment({
        studentId: student?.id, invoiceId: invoiceId || undefined, amount: amt, paymentMethod: method,
        referenceNumber: reference.trim() || undefined, notes: notes.trim() || undefined, paymentDate: date,
      });
      if (!res.success) { setError(res.error); return; }
      const parts = res.allocations.map((a) => `${money(a.amount)} to ${a.invoiceNumber}`);
      if (res.credit > 0) parts.push(`${money(res.credit)} kept as unallocated credit`);
      onSaved(res.receiptNumber, `Payment recorded. Receipt ${res.receiptNumber}: ${parts.join(", ")}.`);
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm";
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center">
          <h3 className="text-xl font-bold text-slate-800">Receive Payment</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={submit} className="p-6 space-y-4 overflow-y-auto">
          <div className="relative">
            <label className="block text-sm font-bold text-slate-700 mb-1">Student</label>
            {student ? (
              <div className="flex items-center justify-between px-4 py-2.5 bg-primary-50 border border-primary-200 rounded-xl text-sm">
                <span><b>{student.name}</b> <span className="text-slate-500">{student.admissionNumber}</span> &middot; owes {money(student.balance)}</span>
                <button type="button" onClick={() => { setStudent(null); setStudentQuery(""); }} className="text-slate-400 hover:text-slate-700" aria-label="Change student"><X className="w-4 h-4" /></button>
              </div>
            ) : (
              <>
                <input name="studentSearch" value={studentQuery} onChange={(e) => setStudentQuery(e.target.value)} placeholder="Search name or admission number..." className={input} autoComplete="off" />
                {hits.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto">
                    {hits.map((h) => (
                      <button type="button" key={h.id} data-student-id={h.id} onClick={() => setStudent(h)} className="w-full text-left px-4 py-2 text-sm hover:bg-slate-50 flex justify-between">
                        <span><b>{h.name}</b> <span className="text-slate-400">{h.admissionNumber}</span></span>
                        <span className="text-slate-500">{money(h.balance)}</span>
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-xs text-slate-400 mt-1">Leave empty only for money you can't identify yet; allocate it later.</p>
              </>
            )}
          </div>
          {student && (
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Apply to</label>
              <select name="invoiceId" value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} className={input}>
                <option value="">Oldest unpaid invoices first ({invoices.length} open)</option>
                {invoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNumber} {i.term ? `(${i.term})` : ""} - balance {money(i.balanceDue)}</option>)}
              </select>
              {invoices.length === 0 && <p className="text-xs text-amber-600 mt-1">This student has no open invoices; the payment will be kept as credit.</p>}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Amount (KES)</label>
              <input name="amount" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Date received</label>
              <input name="paymentDate" type="date" max={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} className={input} />
            </div>
          </div>
          {credit > 0 && <p className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{money(credit)} is more than {invoiceId ? "this invoice's" : "the student's"} balance and will be kept as unallocated credit.</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Method</label>
              <select name="paymentMethod" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={input}>
                {Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Reference {NEEDS_REF.includes(method) ? <span className="text-rose-500">*</span> : <span className="text-slate-400 font-normal">(optional)</span>}</label>
              <input name="referenceNumber" value={reference} onChange={(e) => setReference(e.target.value)} className={input} placeholder={method === "MOBILE_MONEY" ? "e.g. RKT123ABC4" : method === "CHEQUE" ? "Cheque no." : "Bank ref"} />
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">Notes <span className="text-slate-400 font-normal">(optional)</span></label>
            <input name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
          </div>
          {error && <p className="text-sm font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2" role="alert">{error}</p>}
          <div className="pt-2 flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-600 hover:bg-primary-700 rounded-xl disabled:opacity-50">{saving ? "Saving..." : "Record Payment"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ReceiptModal({ receipt, onClose, onReversed }: { receipt: Receipt | null; onClose: () => void; onReversed: (msg: string) => void }) {
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  if (!receipt) return null;
  const r = receipt;

  const doReverse = async () => {
    setError("");
    if (!reason.trim()) return setError("Give a reason for the reversal.");
    setSaving(true);
    try {
      const res = await reversePayment(r.lines[0].id, reason);
      if (!res.success) { setError(res.error); return; }
      setReversing(false);
      setReason("");
      onReversed(`Receipt ${res.receiptNumber} reversed (${money(res.amount)}). Invoice balances restored.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="p-6 border-b border-slate-100 flex justify-between items-start">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase">{r.school}</p>
            <h3 className="text-xl font-bold text-slate-800">Receipt {r.receiptNumber}</h3>
            {r.reversed && <span className="inline-block mt-1 px-2 py-0.5 text-xs font-black text-rose-600 border border-rose-300 rounded">REVERSED</span>}
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto text-sm">
          <dl className="grid grid-cols-[130px_1fr] gap-y-1">
            <dt className="text-slate-500">Date</dt><dd>{new Date(r.paymentDate).toLocaleString("en-KE")}</dd>
            <dt className="text-slate-500">Received from</dt><dd>{r.studentName ? `${r.studentName} (${r.admissionNumber})` : "Unidentified payer"}</dd>
            <dt className="text-slate-500">Method</dt><dd>{METHOD_LABEL[r.paymentMethod] ?? r.paymentMethod}{r.referenceNumber ? ` - ${r.referenceNumber}` : ""}</dd>
            <dt className="text-slate-500">Received by</dt><dd>{r.recordedBy}</dd>
            {r.notes && (<><dt className="text-slate-500">Notes</dt><dd>{r.notes}</dd></>)}
          </dl>
          <table className="w-full text-left">
            <thead><tr className="text-[11px] uppercase text-slate-400 border-b"><th className="py-1">Line</th><th>Applied to</th><th>Status</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {r.lines.map((l) => (
                <tr key={l.id} className="border-b border-slate-50">
                  <td className="py-1.5">{l.receiptNumber}</td>
                  <td>{l.invoiceNumber ?? <span className="text-amber-600">Credit</span>}</td>
                  <td><StatusPill status={l.status} /></td>
                  <td className="text-right font-bold">{money(l.amount)}{l.refunded > 0 && <div className="text-[11px] text-rose-500">refunded {money(l.refunded)}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-right text-lg font-black">Total {money(r.total)}</p>
          {r.outstanding !== null && <p className="text-right text-slate-500">Student's outstanding balance now: <b>{money(r.outstanding)}</b></p>}
          {reversing && (
            <div className="space-y-2 p-3 bg-rose-50 border border-rose-200 rounded-xl">
              <label className="block text-sm font-bold text-rose-700">Why is this receipt being reversed?</label>
              <input name="reverseReason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered against the wrong student" className="w-full px-3 py-2 border border-rose-200 rounded-lg" />
              <p className="text-xs text-rose-600">All lines of this receipt are cancelled, their journals reversed and the invoice balances restored. This can't be undone.</p>
            </div>
          )}
          {error && <p className="text-sm font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2" role="alert">{error}</p>}
        </div>
        <div className="p-4 border-t border-slate-100 flex justify-between gap-2">
          {!r.reversed ? (
            reversing ? (
              <div className="flex gap-2">
                <button onClick={doReverse} disabled={saving} className="px-4 py-2 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl disabled:opacity-50">{saving ? "Saving..." : "Confirm reversal"}</button>
                <button onClick={() => { setReversing(false); setError(""); }} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
              </div>
            ) : (
              <button onClick={() => setReversing(true)} className="flex items-center gap-1 px-4 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50 rounded-xl"><Undo2 className="w-4 h-4" /> Reverse receipt</button>
            )
          ) : <span />}
          <button onClick={() => printReceipt(r)} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-primary-600 hover:bg-primary-700 rounded-xl"><Printer className="w-4 h-4" /> Print</button>
        </div>
      </div>
    </div>
  );
}
