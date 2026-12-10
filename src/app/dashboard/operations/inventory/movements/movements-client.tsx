"use client";

import React, { useState } from "react";
import { ArrowRightLeft, Search, ArrowUpRight, ArrowDownRight, ArrowRight, Download, Plus, X } from "lucide-react";
import { createStockMovement } from "./actions";
import { format } from "date-fns";

type Movement = {
  id: string;
  movementType: string; // IN, OUT, TRANSFER
  quantity: number;
  reference: string | null;
  notes: string | null;
  date: Date;
  item: { name: string };
  sourceStore: { name: string } | null;
  destinationStore: { name: string } | null;
  addedBy?: string | null;
};
type Opt = { id: string; name: string; unit?: string };

export default function MovementsClient({ movements: initial, items, stores }: { movements: Movement[]; items: Opt[]; stores: Opt[] }) {
  const [movements, setMovements] = useState<Movement[]>(initial);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ movementType: "TRANSFER" as "IN" | "OUT" | "TRANSFER", itemId: "", quantity: 1, sourceStoreId: "", destinationStoreId: "", reference: "", notes: "" });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await createStockMovement(form);
      if (!res.ok) { setError(res.error); return; }
      setMovements((prev) => [res.data as Movement, ...prev]);
      setNotice(res.message || "Recorded.");
      setOpen(false);
    } catch {
      setError("Could not record the movement. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const rows = [["Date", "Type", "Item", "Quantity", "From", "To", "Reference", "Notes", "Added by"]].concat(
      filteredMovements.map((m) => [format(new Date(m.date), "yyyy-MM-dd HH:mm"), m.movementType, m.item.name, String(m.quantity), m.sourceStore?.name || "", m.destinationStore?.name || "", m.reference || "", m.notes || "", m.addedBy || ""]),
    );
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "stock-movements.csv";
    a.click();
  };
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");

  const filteredMovements = movements.filter((txn) => {
    const matchesSearch =
      txn.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      txn.item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (txn.reference || "").toLowerCase().includes(searchTerm.toLowerCase());
      
    const matchesType = typeFilter === "All" || txn.movementType === typeFilter;

    return matchesSearch && matchesType;
  });

  return (
    <>
    {notice && <div className="mb-4 px-4 py-3 rounded-2xl bg-emerald-50 text-emerald-700 text-sm font-bold flex justify-between">{notice}<button onClick={() => setNotice("")}>x</button></div>}
    <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
      <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
         <div className="flex items-center gap-4">
            <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl hidden md:block">
               <ArrowRightLeft className="w-6 h-6" />
            </div>
            <div>
               <h2 className="text-lg font-black text-slate-800">Stock Movements Ledger</h2>
               <p className="text-sm font-medium text-slate-500">Immutable log of all inventory transactions and transfers.</p>
            </div>
         </div>
         <div className="flex gap-2">
           <button onClick={exportCsv} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200/60 hover:bg-slate-50 text-slate-700 rounded-xl font-bold text-sm transition-all shadow-sm">
              <Download className="w-4 h-4" />
              Export CSV
           </button>
           <button onClick={() => { setError(""); setOpen(true); }} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm">
              <Plus className="w-4 h-4" />
              Record Movement
           </button>
         </div>
      </div>

      <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
         <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input 
              type="text" 
              placeholder="Search by ID, Item, or Ref..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" 
            />
         </div>
         <div className="flex gap-2">
            <select 
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-900 cursor-pointer"
            >
               <option value="All">All Types</option>
               <option value="IN">Stock In</option>
               <option value="OUT">Stock Out</option>
               <option value="TRANSFER">Transfer</option>
            </select>
         </div>
      </div>
      
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/50">
              <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Transaction</th>
              <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Item & Qty</th>
              <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Movement Path</th>
              <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Reference</th>
              <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredMovements.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-sm font-medium text-slate-500">
                  {movements.length ? "No movements match your filters." : "No stock movements yet. Receipts (GRN), issues and transfers appear here."}
                </td>
              </tr>
            ) : (
              filteredMovements.map((txn) => (
                <tr key={txn.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-4 px-6">
                    <span className="font-bold text-slate-700 text-sm">{txn.id.slice(0, 8).toUpperCase()}</span>
                    <div className="mt-1">
                       <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider rounded-md ${
                          txn.movementType === 'IN' ? 'bg-emerald-50 text-emerald-600' :
                          txn.movementType === 'OUT' ? 'bg-rose-50 text-rose-600' :
                          txn.movementType === 'TRANSFER' ? 'bg-amber-50 text-amber-600' :
                          'bg-slate-50 text-slate-600'
                       }`}>
                          {txn.movementType === 'IN' && <ArrowDownRight className="w-3 h-3" />}
                          {txn.movementType === 'OUT' && <ArrowUpRight className="w-3 h-3" />}
                          {txn.movementType === 'TRANSFER' && <ArrowRightLeft className="w-3 h-3" />}
                          {txn.movementType}
                       </span>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <p className="font-bold text-slate-800 text-sm">{txn.item.name}</p>
                    <p className={`text-xs font-black mt-0.5 ${
                       txn.movementType === 'IN' ? 'text-emerald-600' :
                       txn.movementType === 'OUT' ? 'text-rose-600' : 'text-slate-600'
                    }`}>
                       {txn.movementType === 'IN' ? '+' : txn.movementType === 'OUT' ? '-' : ''}{txn.quantity} units
                    </p>
                  </td>
                  <td className="py-4 px-6">
                     <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-slate-600 truncate max-w-[120px]" title={txn.sourceStore?.name || "External"}>
                          {txn.sourceStore?.name || "External"}
                        </span>
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="text-xs font-bold text-slate-800 truncate max-w-[120px]" title={txn.destinationStore?.name || "External"}>
                          {txn.destinationStore?.name || "External"}
                        </span>
                     </div>
                  </td>
                  <td className="py-4 px-6">
                     <span className="text-xs font-bold text-primary-600">{txn.reference || "-"}</span>
                     {txn.notes && <p className="text-[10px] text-slate-500 mt-0.5 max-w-[220px] truncate" title={txn.notes}>{txn.notes}</p>}
                     {txn.addedBy && <p className="text-[10px] text-slate-400 mt-0.5">By {txn.addedBy}</p>}
                  </td>
                  <td className="py-4 px-6 text-right">
                     <p className="font-bold text-slate-700 text-sm">
                       {format(new Date(txn.date), "MMM dd, yyyy, HH:mm")}
                     </p>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
    {open && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
        <form onSubmit={save} className="bg-white rounded-3xl w-full max-w-lg shadow-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-black text-slate-800">Record Stock Movement</h3>
            <button type="button" onClick={() => setOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
          </div>
          {error && <p className="text-sm font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-bold text-slate-500 uppercase col-span-2">Type
              <select value={form.movementType} onChange={(e) => setForm({ ...form, movementType: e.target.value as any })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                <option value="TRANSFER">Transfer between stores</option>
                <option value="IN">Stock adjustment IN (found / opening balance)</option>
                <option value="OUT">Stock adjustment OUT (damaged / lost)</option>
              </select>
            </label>
            <label className="text-xs font-bold text-slate-500 uppercase">Item
              <select required value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                <option value="">Select...</option>
                {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-500 uppercase">Quantity
              <input required type="number" min={1} step={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
            </label>
            {form.movementType !== "IN" && (
              <label className="text-xs font-bold text-slate-500 uppercase">From store
                <select required value={form.sourceStoreId} onChange={(e) => setForm({ ...form, sourceStoreId: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                  <option value="">Select...</option>
                  {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
            {form.movementType !== "OUT" && (
              <label className="text-xs font-bold text-slate-500 uppercase">To store
                <select required value={form.destinationStoreId} onChange={(e) => setForm({ ...form, destinationStoreId: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                  <option value="">Select...</option>
                  {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
            <label className="text-xs font-bold text-slate-500 uppercase">Reference
              <input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
            </label>
            <label className="text-xs font-bold text-slate-500 uppercase col-span-2">Reason / notes {form.movementType !== "TRANSFER" && "(required)"}
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-primary-900 text-white rounded-xl text-sm font-bold disabled:opacity-50">{saving ? "Saving..." : "Save Movement"}</button>
          </div>
        </form>
      </div>
    )}
    </>
  );
}
