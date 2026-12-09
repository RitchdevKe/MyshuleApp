"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgePercent, Plus, X, CheckCircle2, Pencil } from "lucide-react";
import { applyDiscount } from "./actions";
import { searchInvoices } from "../adjustments/actions";

type Discounted = {
  id: string; invoiceNumber: string; subTotal: number; discount: number; totalAmount: number; balanceDue: number; status: string;
  changedBy: string | null; student: { firstName: string; lastName: string; admissionNumber: string };
};
type Inv = { id: string; invoiceNumber: string; subTotal: number; discount: number; totalAmount: number; amountPaid: number; status: string; student: { firstName: string; lastName: string; admissionNumber: string } };

const money = (n: number) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function DiscountClient({ initialInvoices, allInvoices }: { initialInvoices: Discounted[]; allInvoices: Inv[] }) {
  const router = useRouter();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [options, setOptions] = useState<Inv[]>(allInvoices);
  const [query, setQuery] = useState("");
  const [selectedInvoice, setSelectedInvoice] = useState("");
  const [mode, setMode] = useState<"AMOUNT" | "PERCENT">("AMOUNT");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(async () => {
      const rows = (await searchInvoices(query)) as Inv[];
      setOptions(rows.filter((r) => r.status !== "CANCELLED"));
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  const selected = options.find((o) => o.id === selectedInvoice) ?? null;
  const discount = selected && value !== "" ? (mode === "PERCENT" ? (selected.subTotal * Number(value)) / 100 : Number(value)) : null;

  const open = (inv?: Discounted) => {
    setError(null);
    setReason("");
    setMode("AMOUNT");
    if (inv) {
      setQuery(inv.invoiceNumber);
      setOptions((prev) => (prev.some((p) => p.id === inv.id) ? prev : [{ ...inv, amountPaid: inv.totalAmount - inv.balanceDue }, ...prev]));
      setSelectedInvoice(inv.id);
      setValue(String(inv.discount));
    } else {
      setSelectedInvoice("");
      setValue("");
    }
    setIsModalOpen(true);
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedInvoice) return setError("Select an invoice.");
    if (value === "" || !(Number(value) >= 0)) return setError("Enter a discount of zero or more.");
    if (!reason.trim()) return setError("Enter a reason (e.g. scholarship, sibling discount, waiver).");
    setSaving(true);
    const res = await applyDiscount({ invoiceId: selectedInvoice, mode, value: Number(value), reason });
    setSaving(false);
    if (!res.success) return setError(res.error ?? "Failed to apply the discount.");
    setNotice(res.message ?? "Discount applied.");
    setIsModalOpen(false);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <p className="text-sm text-slate-500 font-medium">Scholarships, bursaries, sibling discounts and waivers applied to invoices.</p>
        <button onClick={() => open()} className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-xl font-semibold flex items-center gap-2">
          <Plus className="w-5 h-5" /> Apply Discount
        </button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-semibold border border-emerald-100" role="status">
          <CheckCircle2 className="w-4 h-4" /> {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {initialInvoices.map((invoice) => (
          <div key={invoice.id} data-invoice={invoice.invoiceNumber} className="bg-white/80 backdrop-blur-lg rounded-3xl border border-slate-200/80 shadow-sm p-6 flex items-start gap-5">
            <div className="p-4 bg-purple-50 text-purple-600 rounded-2xl"><BadgePercent className="w-8 h-8" /></div>
            <div className="flex-1">
              <div className="flex justify-between">
                <h3 className="text-lg font-black text-slate-800">Invoice #{invoice.invoiceNumber}</h3>
                <button onClick={() => open(invoice)} aria-label="Change discount" className="p-1.5 text-slate-400 hover:text-purple-600 rounded-lg"><Pencil className="w-4 h-4" /></button>
              </div>
              <p className="text-xs font-bold text-slate-500 mb-4">
                {invoice.student.firstName} {invoice.student.lastName} · {invoice.student.admissionNumber}
                {invoice.changedBy ? ` · by ${invoice.changedBy}` : ""}
              </p>
              <div className="grid grid-cols-3 gap-2 pt-4 border-t border-slate-100 text-xs">
                <div><p className="text-slate-400 font-bold">Charges</p><p className="font-bold text-slate-700">{money(invoice.subTotal)}</p></div>
                <div><p className="text-slate-400 font-bold">Discount</p><p className="font-black text-rose-500">- {money(invoice.discount)}</p></div>
                <div><p className="text-slate-400 font-bold">Balance</p><p className="font-bold text-slate-700">{money(invoice.balanceDue)}</p></div>
              </div>
            </div>
          </div>
        ))}
        {initialInvoices.length === 0 && <div className="col-span-full text-center py-12 text-slate-500 font-medium">No discounts applied yet.</div>}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <form onSubmit={handleApply} noValidate className="bg-white rounded-3xl p-6 w-full max-w-md shadow-xl border border-slate-100">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-slate-800">Apply Discount</h2>
              <button type="button" onClick={() => setIsModalOpen(false)} aria-label="Close" className="text-slate-400 hover:text-slate-600"><X className="w-6 h-6" /></button>
            </div>
            <div className="space-y-4">
              {error && <div className="p-3 bg-red-50 text-red-600 rounded-lg text-sm font-medium" role="alert">{error}</div>}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="disc-search">Find invoice</label>
                <input id="disc-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Invoice no, student name or ADM no"
                  className="w-full p-3 mb-2 rounded-xl border border-slate-200 bg-slate-50 outline-none" />
                <select id="disc-invoice" value={selectedInvoice} onChange={(e) => setSelectedInvoice(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 outline-none">
                  <option value="">-- Choose invoice ({options.length}) --</option>
                  {options.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      #{inv.invoiceNumber} - {inv.student.firstName} {inv.student.lastName} (charges KSh {inv.subTotal.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="disc-mode">Type</label>
                  <select id="disc-mode" value={mode} onChange={(e) => setMode(e.target.value as "AMOUNT" | "PERCENT")} className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <option value="AMOUNT">KSh</option>
                    <option value="PERCENT">%</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="disc-value">{mode === "PERCENT" ? "Percent of charges" : "Discount amount"}</label>
                  <input id="disc-value" type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} placeholder={mode === "PERCENT" ? "e.g. 50" : "e.g. 1500"}
                    className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 outline-none" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="disc-reason">Reason</label>
                <input id="disc-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Sports scholarship" className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 outline-none" />
              </div>
              {selected && discount !== null && Number.isFinite(discount) && (
                <p className="text-sm text-slate-600" data-testid="disc-preview">
                  Discount KSh {money(discount)} · new total KSh {money(selected.subTotal - discount)} · balance KSh {money(selected.subTotal - discount - selected.amountPaid)}
                </p>
              )}
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
                <button type="submit" disabled={saving} className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-6 py-2 rounded-xl font-semibold">
                  {saving ? "Saving..." : "Apply"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
