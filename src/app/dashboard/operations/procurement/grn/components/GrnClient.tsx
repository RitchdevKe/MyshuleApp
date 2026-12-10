"use client";

import React, { useState, useTransition } from "react";
import { Truck, Search, Filter, CheckCircle2, AlertTriangle, FileBox, FilePlus, X, Save, Trash2, Edit } from "lucide-react";
import { createGRN, updateGRN, cancelGRN, type GrnLine } from "../actions";
import { fmtKES } from "../../../inventory/_lib/format";

type Opt = { id: string; name: string; unit?: string; unitCost?: number };
const blankLine = (): GrnLine => ({ itemId: "", storeId: "", quantity: 1, unitCost: 0 });

export default function GrnClient({
  initialGRNs,
  purchaseOrders,
  items,
  stores,
}: {
  initialGRNs: any[];
  purchaseOrders: any[];
  items: Opt[];
  stores: Opt[];
}) {
  const [lines, setLines] = useState<GrnLine[]>([blankLine()]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const linesTotal = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0), 0);
  const setLine = (i: number, patch: Partial<GrnLine>) => setLines((prev) => prev.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const [grns, setGrns] = useState(initialGRNs);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGRN, setEditingGRN] = useState<any>(null);
  const [isPending, startTransition] = useTransition();

  // Form states
  const [grnNumber, setGrnNumber] = useState("");
  const [poId, setPoId] = useState("");
  const [receivedBy, setReceivedBy] = useState("");
  const [condition, setCondition] = useState("GOOD");
  const [status, setStatus] = useState("COMPLETED");
  const [receivedDate, setReceivedDate] = useState(new Date().toISOString().split("T")[0]);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Statuses");

  const openModal = (grn: any = null) => {
    if (grn) {
      setEditingGRN(grn);
      setGrnNumber(grn.grnNumber);
      setPoId(grn.poId);
      setReceivedBy(grn.receivedBy);
      setCondition(grn.condition || "GOOD");
      setStatus(grn.status || "COMPLETED");
      setReceivedDate(new Date(grn.receivedDate).toISOString().split("T")[0]);
    } else {
      setEditingGRN(null);
      setGrnNumber(`GRN-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`);
      setLines([{ ...blankLine(), storeId: stores.length === 1 ? stores[0].id : "" }]);
      setPoId("");
      setReceivedBy("");
      setCondition("GOOD");
      setStatus("COMPLETED");
      setReceivedDate(new Date().toISOString().split("T")[0]);
    }
    setError("");
    setIsModalOpen(true);
  };

  const closeModal = () => setIsModalOpen(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!editingGRN && !poId) {
      setError("Please select a Purchase Order");
      return;
    }
    const selectedPO = purchaseOrders.find((po) => po.id === poId);

    startTransition(async () => {
      try {
        if (editingGRN) {
          const res = await updateGRN(editingGRN.id, { receivedBy, condition, status, receivedDate });
          if (!res.ok) { setError(res.error); return; }
          setGrns((prev) => prev.map((g) => (g.id === editingGRN.id ? { ...g, receivedBy, condition, status, receivedDate } : g)));
          setNotice(res.message || "GRN updated.");
        } else {
          const res = await createGRN({ grnNumber, poId, receivedBy, condition, status, receivedDate, lines });
          if (!res.ok) { setError(res.error); return; }
          const shown = lines.filter((l) => l.itemId).map((l) => ({
            item: items.find((x) => x.id === l.itemId)?.name, unit: items.find((x) => x.id === l.itemId)?.unit,
            store: stores.find((x) => x.id === l.storeId)?.name, quantity: Number(l.quantity),
          }));
          setGrns((prev) => [{
            id: res.data!.id, grnNumber, poId, receivedBy, condition, status, receivedDate,
            purchaseOrder: selectedPO, supplier: selectedPO?.supplier, lines: shown, value: res.data!.value, entryNumber: res.data!.entryNumber,
          }, ...prev]);
          setNotice(res.message || "GRN saved.");
        }
        closeModal();
      } catch (error) {
        console.error("Error saving GRN:", error);
        setError("Could not save the GRN. Please try again.");
      }
    });
  };

  const handleDelete = (id: string) => {
    if (!confirm("Cancel this GRN? The received stock is taken back out of the store and the journal is reversed.")) return;
    startTransition(async () => {
      const res = await cancelGRN(id);
      if (!res.ok) { alert(res.error); return; }
      setGrns((prev) => prev.map((g) => (g.id === id ? { ...g, status: "CANCELLED" } : g)));
      setNotice(res.message || "GRN cancelled.");
    });
  };

  const filteredGRNs = grns.filter((g) => {
    const matchesSearch =
      g.grnNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      g.purchaseOrder?.poNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      g.supplier?.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus =
      statusFilter === "All Statuses" || g.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {notice && <div className="px-4 py-3 rounded-2xl bg-emerald-50 text-emerald-700 text-sm font-bold flex justify-between">{notice}<button onClick={() => setNotice("")}>x</button></div>}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Total GRNs</h3>
          <p className="text-3xl font-black text-slate-800 mt-2">{grns.length}</p>
        </div>
        <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Completed</h3>
          <p className="text-3xl font-black text-emerald-600 mt-2">{grns.filter(g => g.status === 'COMPLETED').length}</p>
        </div>
        <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Discrepancies</h3>
          <p className="text-3xl font-black text-rose-600 mt-2">{grns.filter(g => g.status === 'DISCREPANCY').length}</p>
        </div>
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl hidden md:block">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-800">Goods Received Notes (GRN)</h2>
              <p className="text-sm font-medium text-slate-500">Log and verify incoming shipments against original Purchase Orders.</p>
            </div>
          </div>
          <button
            onClick={() => openModal()}
            className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20"
          >
            <FilePlus className="w-4 h-4" />
            Create New GRN
          </button>
        </div>

        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by GRN, PO, or supplier..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-900 cursor-pointer"
            >
              <option>All Statuses</option>
              <option>COMPLETED</option>
              <option>DISCREPANCY</option>
              <option>CANCELLED</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">GRN ID & PO Ref</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Supplier</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Received Info</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status & Condition</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredGRNs.map((record) => (
                <tr key={record.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="py-4 px-6">
                    <span className="font-bold text-slate-700 text-sm">{record.grnNumber}</span>
                    <div className="flex items-center gap-1 mt-0.5">
                      <span className="text-[10px] font-bold text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded uppercase">
                        {record.purchaseOrder?.poNumber || "Unknown PO"}
                      </span>
                    </div>
                    {record.lines?.length > 0 && (
                      <p className="text-[10px] font-medium text-slate-500 mt-1 max-w-[260px]">
                        {record.lines.map((l: any) => `${l.quantity} ${l.unit ?? ""} ${l.item} -> ${l.store}`).join("; ")}
                      </p>
                    )}
                  </td>
                  <td className="py-4 px-6">
                    <span className="font-bold text-slate-800 text-sm">{record.supplier?.name || "Unknown"}</span>
                    <p className="text-[10px] font-bold text-slate-500 mt-0.5">{fmtKES(record.value)}{record.entryNumber ? ` / ${record.entryNumber}` : " / not posted"}</p>
                  </td>
                  <td className="py-4 px-6">
                    <p className="font-bold text-slate-700 text-sm">
                      {new Date(record.receivedDate).toLocaleDateString()}
                    </p>
                    <p className="text-[10px] font-medium text-slate-500 mt-0.5">
                      By {record.receivedBy}
                    </p>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex flex-col gap-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg w-fit ${
                          record.status === "COMPLETED"
                            ? "bg-emerald-50 text-emerald-600"
                            : record.status === "CANCELLED"
                            ? "bg-slate-100 text-slate-500"
                            : "bg-rose-50 text-rose-600"
                        }`}
                      >
                        {record.status === "COMPLETED" && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {record.status === "DISCREPANCY" && <AlertTriangle className="w-3.5 h-3.5" />}
                        {record.status}
                      </span>
                      {record.condition && record.condition !== "GOOD" && (
                        <span className="text-[10px] font-bold text-rose-600 max-w-[200px] leading-tight">
                          Note: {record.condition}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-right">
                    {record.status !== "CANCELLED" && <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => openModal(record)}
                        className="p-2 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                        title="Edit GRN"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(record.id)}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Cancel GRN"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>}
                  </td>
                </tr>
              ))}
              {filteredGRNs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    {grns.length ? "No GRNs match your filters." : "No goods received yet. Click Create New GRN when a delivery arrives against a PO."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h2 className="text-xl font-bold text-slate-800">
                {editingGRN ? "Edit GRN" : "Create New GRN"}
              </h2>
              <button
                onClick={closeModal}
                className="p-2 hover:bg-slate-200/50 rounded-full transition-colors"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto">
              {error && <p className="mb-4 text-sm font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">{error}</p>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">GRN Number</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingGRN}
                    value={grnNumber}
                    onChange={(e) => setGrnNumber(e.target.value)}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Purchase Order</label>
                  <select
                    required
                    disabled={!!editingGRN}
                    value={poId}
                    onChange={(e) => setPoId(e.target.value)}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
                  >
                    <option value="" disabled>Select a PO</option>
                    {editingGRN && !purchaseOrders.some((po) => po.id === poId) && (
                      <option value={poId}>{editingGRN.purchaseOrder?.poNumber}</option>
                    )}
                    {purchaseOrders.map((po) => (
                      <option key={po.id} value={po.id}>
                        {po.poNumber} - {po.supplier?.name} ({fmtKES(po.totalAmount)}, {po.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Received Date</label>
                  <input
                    type="date"
                    required
                    value={receivedDate}
                    onChange={(e) => setReceivedDate(e.target.value)}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Received By</label>
                  <input
                    type="text"
                    required
                    value={receivedBy}
                    onChange={(e) => setReceivedBy(e.target.value)}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
                    placeholder="E.g. Jane Doe"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
                  >
                    <option value="COMPLETED">Completed</option>
                    <option value="DISCREPANCY">Discrepancy</option>
                  </select>
                </div>
                {!editingGRN && (
                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-sm font-bold text-slate-700">Items received</label>
                      <button type="button" onClick={() => setLines((p) => [...p, { ...blankLine(), storeId: p[0]?.storeId || "" }])} className="text-xs font-bold text-primary-600">+ Add item</button>
                    </div>
                    {items.length === 0 && <p className="text-xs font-bold text-amber-700 mb-2">No inventory items yet. Add items under Inventory &gt; Items first.</p>}
                    <div className="space-y-2">
                      {lines.map((l, i) => (
                        <div key={i} className="grid grid-cols-12 gap-2 items-center">
                          <select aria-label="Item" value={l.itemId} onChange={(e) => { const it = items.find((x) => x.id === e.target.value); setLine(i, { itemId: e.target.value, unitCost: l.unitCost || it?.unitCost || 0 }); }} className="col-span-4 px-2 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm">
                            <option value="">Item...</option>
                            {items.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.unit})</option>)}
                          </select>
                          <select aria-label="Store" value={l.storeId} onChange={(e) => setLine(i, { storeId: e.target.value })} className="col-span-3 px-2 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm">
                            <option value="">Store...</option>
                            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                          <input aria-label="Quantity" type="number" min={1} step={1} value={l.quantity} onChange={(e) => setLine(i, { quantity: Number(e.target.value) })} className="col-span-2 px-2 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm" />
                          <input aria-label="Unit cost" type="number" min={0} step="0.01" value={l.unitCost} onChange={(e) => setLine(i, { unitCost: Number(e.target.value) })} className="col-span-2 px-2 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm" />
                          <button type="button" onClick={() => setLines((p) => (p.length > 1 ? p.filter((_, j) => j !== i) : p))} className="col-span-1 text-slate-400 hover:text-rose-600"><X className="w-4 h-4" /></button>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-sm font-bold text-slate-700">Received value: {fmtKES(linesTotal)} <span className="text-xs font-medium text-slate-500">(posts Dr General Expenses / Cr Accounts Payable)</span></p>
                  </div>
                )}
                <div className="md:col-span-2">
                  <label className="block text-sm font-bold text-slate-700 mb-2">Condition / Notes (Optional)</label>
                  <textarea
                    value={condition}
                    onChange={(e) => setCondition(e.target.value)}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900 min-h-[100px]"
                    placeholder="E.g. GOOD, Missing 2 items, 1 damaged box."
                  />
                </div>
              </div>

              <div className="mt-8 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex items-center gap-2 px-6 py-2.5 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {isPending ? "Saving..." : "Save GRN"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
