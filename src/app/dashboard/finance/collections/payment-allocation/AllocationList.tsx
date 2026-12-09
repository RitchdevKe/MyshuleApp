"use client";

import React, { useEffect, useState } from "react";
import { SplitSquareHorizontal, X } from "lucide-react";
import { allocatePayment, getUnallocatedPayments } from "./actions";
import { getStudentInvoices, searchStudents } from "../payments-receipts/actions";

type Data = Awaited<ReturnType<typeof getUnallocatedPayments>>;
type Item = Data["payments"][number];
type OpenInvoice = Awaited<ReturnType<typeof getStudentInvoices>>[number];
type StudentHit = Awaited<ReturnType<typeof searchStudents>>[number];

const money = (n: number) => `KSh ${Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 2 })}`;

export default function AllocationList({ initial }: { initial: Data }) {
  const [data, setData] = useState(initial);
  const [notice, setNotice] = useState("");

  const refresh = async (msg: string) => {
    setNotice(msg);
    setData(await getUnallocatedPayments());
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex justify-between" role="status">
          <span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/80 backdrop-blur-lg rounded-3xl border border-amber-200/80 shadow-sm p-8 flex flex-col items-center justify-center text-center">
          <div className="w-20 h-20 bg-amber-50 text-amber-500 rounded-full flex items-center justify-center mx-auto mb-5 shadow-inner">
            <SplitSquareHorizontal className="w-10 h-10" />
          </div>
          <h3 className="text-2xl font-black text-slate-800 mb-2">Unallocated Funds</h3>
          <p className="text-4xl font-black text-amber-500 mb-2" data-testid="unallocated-total">{money(data.totalUnallocated)}</p>
          <p className="text-sm text-slate-500 font-semibold mb-4">{data.payments.length} payment(s)</p>
          <p className="text-sm text-slate-500 font-medium max-w-sm mx-auto">
            Overpayments and money received without a matching invoice. Allocate each one to an open invoice; any amount above the invoice balance stays here as credit.
          </p>
        </div>

        <div className="bg-gradient-to-br from-white to-slate-50/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col h-full max-h-[640px]">
          <div className="p-5 border-b border-slate-100 bg-white/40 sticky top-0 z-10">
            <h3 className="font-bold text-slate-800">Pending Allocations</h3>
          </div>
          <div className="p-4 overflow-y-auto flex-1 space-y-4">
            {data.payments.length === 0 && <div className="text-center text-slate-500 py-8">No unallocated payments. Everything received is matched to an invoice.</div>}
            {data.payments.map((item) => <AllocationRow key={item.id} item={item} onDone={refresh} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

function AllocationRow({ item, onDone }: { item: Item; onDone: (msg: string) => void }) {
  const [student, setStudent] = useState<{ id: string; name: string; admissionNumber: string } | null>(item.student);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<StudentHit[]>([]);
  const [invoices, setInvoices] = useState<OpenInvoice[] | null>(null);
  const [invoiceId, setInvoiceId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setInvoices(null);
    setInvoiceId("");
    if (student) getStudentInvoices(student.id).then((inv) => { setInvoices(inv); if (inv[0]) setInvoiceId(inv[0].id); });
  }, [student]);

  useEffect(() => {
    if (student || query.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => setHits(await searchStudents(query)), 300);
    return () => clearTimeout(t);
  }, [query, student]);

  const allocate = async () => {
    setError("");
    if (!invoiceId) return setError("Choose an invoice.");
    setSaving(true);
    try {
      const res = await allocatePayment(item.id, invoiceId);
      if (!res.success) { setError(res.error); return; }
      onDone(
        `${money(res.allocated)} of ${item.receiptNumber} allocated to ${res.invoice.invoiceNumber} (balance now ${money(res.invoice.balanceDue)}).` +
        (res.remaining > 0 ? ` ${money(res.remaining)} stays as credit on ${res.remainingReceipt}.` : ""),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 bg-white rounded-2xl border border-slate-100 shadow-sm hover:border-primary-200 transition-colors space-y-3" data-payment-id={item.id}>
      <div className="flex justify-between gap-2">
        <div>
          <p className="font-bold text-slate-800">{money(item.available)} <span className="text-slate-400 font-medium text-sm ml-2">{item.receiptNumber}{item.referenceNumber ? ` - ${item.referenceNumber}` : ""}</span></p>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            Received {new Date(item.paymentDate).toLocaleDateString("en-KE")} via {item.paymentMethod.replace("_", " ").toLowerCase()}
            {item.notes && <span className="ml-2">- {item.notes}</span>}
          </p>
        </div>
      </div>
      {student ? (
        <div className="flex items-center justify-between text-sm bg-slate-50 rounded-xl px-3 py-2">
          <span><b>{student.name}</b> <span className="text-slate-400">{student.admissionNumber}</span></span>
          {!item.student && <button onClick={() => setStudent(null)} className="text-slate-400 hover:text-slate-700" aria-label="Change student"><X className="w-4 h-4" /></button>}
        </div>
      ) : (
        <div className="relative">
          <input name="allocStudent" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find the student (name or adm no)..." className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" autoComplete="off" />
          {hits.length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
              {hits.map((h) => (
                <button key={h.id} data-student-id={h.id} onClick={() => setStudent({ id: h.id, name: h.name, admissionNumber: h.admissionNumber })} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50">
                  <b>{h.name}</b> <span className="text-slate-400">{h.admissionNumber}</span> <span className="float-right text-slate-500">{money(h.balance)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {student && (
        <div className="flex items-center gap-2">
          {invoices === null ? <span className="text-sm text-slate-400">Loading invoices...</span> : invoices.length === 0 ? (
            <span className="text-sm text-amber-600">This student has no open invoices.</span>
          ) : (
            <select name="allocInvoice" value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-sm">
              {invoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNumber} {i.term ? `(${i.term})` : ""} - balance {money(i.balanceDue)}</option>)}
            </select>
          )}
          <button onClick={allocate} disabled={saving || !invoices?.length} className="px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white font-bold text-sm rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap">
            {saving ? "Saving..." : "Allocate"}
          </button>
        </div>
      )}
      {error && <p className="text-sm font-semibold text-rose-600" role="alert">{error}</p>}
    </div>
  );
}
