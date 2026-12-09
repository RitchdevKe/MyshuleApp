"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, LayoutList, X, Trash2, Pencil, CheckCircle2 } from "lucide-react";
import { createFeeStructure, updateFeeStructure, deleteFeeStructure } from "./actions";

type Item = { name: string; amount: number | string };
type Structure = {
  id: string;
  name: string;
  academicYearId: string;
  classId: string;
  totalAmount: number;
  class?: { name: string } | null;
  academicYear?: { name: string } | null;
  items: { id: string; name: string; amount: number }[];
  createdByName?: string | null;
};

const fmt = (n: number) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function FeeStructuresClient({
  initialData,
  academicYears,
  classes,
}: {
  initialData: Structure[];
  academicYears: { id: string; name: string }[];
  classes: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [structures, setStructures] = useState<Structure[]>(initialData);
  const [editing, setEditing] = useState<Structure | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formData, setFormData] = useState({ name: "", academicYearId: "", classId: "" });
  const [items, setItems] = useState<Item[]>([{ name: "Tuition Fee", amount: "" }]);

  // Keep local list in step with fresh server data after router.refresh().
  const [lastInitial, setLastInitial] = useState(initialData);
  if (initialData !== lastInitial) {
    setLastInitial(initialData);
    setStructures(initialData);
  }

  const total = items.reduce((s, i) => s + (Number(i.amount) || 0), 0);

  const openCreate = () => {
    setEditing(null);
    setFormData({ name: "", academicYearId: academicYears[0]?.id ?? "", classId: "" });
    setItems([{ name: "Tuition Fee", amount: "" }]);
    setError(null);
    setIsModalOpen(true);
  };

  const openEdit = (s: Structure) => {
    setEditing(s);
    setFormData({ name: s.name, academicYearId: s.academicYearId, classId: s.classId });
    setItems(s.items.map((i) => ({ name: i.name, amount: i.amount })));
    setError(null);
    setIsModalOpen(true);
  };

  const handleItemChange = (index: number, field: "name" | "amount", value: string) => {
    setItems(items.map((it, i) => (i === index ? { ...it, [field]: value } : it)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!formData.name.trim()) return setError("Structure name is required.");
    if (!formData.academicYearId) return setError("Select an academic year.");
    if (!formData.classId) return setError("Select a class.");
    if (items.length === 0) return setError("Add at least one fee item.");
    if (items.some((i) => !String(i.name).trim())) return setError("Every fee item needs a name.");
    if (items.some((i) => i.amount === "" || !Number.isFinite(Number(i.amount)) || Number(i.amount) < 0))
      return setError("Every fee item needs an amount of zero or more.");
    if (total <= 0) return setError("The structure total must be more than zero.");

    setIsSubmitting(true);
    const payload = { ...formData, items: items.map((i) => ({ name: String(i.name).trim(), amount: Number(i.amount) })) };
    const res = editing ? await updateFeeStructure(editing.id, payload) : await createFeeStructure(payload);
    setIsSubmitting(false);
    if (!res.success) return setError(res.error || "Failed to save fee structure.");

    const yearName = academicYears.find((y) => y.id === formData.academicYearId)?.name;
    const className = classes.find((c) => c.id === formData.classId)?.name;
    const local: Structure = {
      id: editing?.id ?? (res as { id?: string }).id ?? `tmp-${Date.now()}`,
      name: payload.name.trim(),
      academicYearId: formData.academicYearId,
      classId: formData.classId,
      totalAmount: total,
      academicYear: { name: yearName ?? "" },
      class: { name: className ?? "" },
      items: payload.items.map((i, k) => ({ id: `l-${k}`, ...i })),
      createdByName: editing?.createdByName ?? "you",
    };
    setStructures((prev) => (editing ? prev.map((s) => (s.id === editing.id ? local : s)) : [local, ...prev]));
    setNotice(editing ? `Saved "${local.name}".` : `Created "${local.name}".`);
    setIsModalOpen(false);
    router.refresh();
  };

  const handleDelete = async (s: Structure) => {
    if (!window.confirm(`Delete fee structure "${s.name}"? Invoices already issued are not changed.`)) return;
    setDeletingId(s.id);
    setError(null);
    const res = await deleteFeeStructure(s.id);
    setDeletingId(null);
    if (!res.success) {
      setNotice(null);
      setError(res.error || "Failed to delete.");
      return;
    }
    setStructures((prev) => prev.filter((x) => x.id !== s.id));
    setNotice(`Deleted "${s.name}".`);
    router.refresh();
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div className="col-span-1 md:col-span-2 lg:col-span-3 flex justify-between items-center bg-white/40 p-4 rounded-2xl border border-white/60 backdrop-blur-md">
          <h2 className="text-lg font-bold text-slate-800">Fee Structures ({structures.length})</h2>
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-sm transition-all shadow-sm">
            <Plus className="w-4 h-4" />
            New Structure
          </button>
        </div>

        {notice && (
          <div className="col-span-full flex items-center gap-2 p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-semibold border border-emerald-100" role="status">
            <CheckCircle2 className="w-4 h-4" /> {notice}
          </div>
        )}
        {error && !isModalOpen && (
          <div className="col-span-full p-3 bg-red-50 text-red-600 rounded-xl text-sm font-medium border border-red-100" role="alert">{error}</div>
        )}

        {structures.map((struct) => (
          <div key={struct.id} data-structure={struct.name} className="bg-gradient-to-br from-white to-slate-50/80 rounded-3xl border border-slate-200/80 shadow-sm p-6 hover:shadow-xl transition-all duration-300 flex flex-col">
            <div className="flex justify-between items-start mb-6">
              <div className="p-3 bg-secondary-50 text-secondary-600 rounded-2xl">
                <LayoutList className="w-6 h-6" />
              </div>
              <div className="flex gap-1">
                <button onClick={() => openEdit(struct)} title="Edit" aria-label={`Edit ${struct.name}`} className="p-2 text-slate-400 hover:text-primary-700 hover:bg-primary-50 rounded-xl">
                  <Pencil className="w-4 h-4" />
                </button>
                <button onClick={() => handleDelete(struct)} disabled={deletingId === struct.id} title="Delete" aria-label={`Delete ${struct.name}`} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl disabled:opacity-50">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <h3 className="text-xl font-black text-slate-800 mb-1">{struct.name}</h3>
            <p className="text-xs font-semibold text-slate-500 mb-4">
              {struct.class?.name} • {struct.academicYear?.name}
              {struct.createdByName ? ` • Added by ${struct.createdByName}` : ""}
            </p>
            <div className="space-y-3 mb-6 flex-grow">
              {struct.items?.map((item) => (
                <div key={item.id} className="flex justify-between text-sm">
                  <span className="font-semibold text-slate-500">{item.name}</span>
                  <span className="font-bold text-slate-700">KSh {fmt(item.amount)}</span>
                </div>
              ))}
            </div>
            <div className="pt-4 border-t border-slate-200/80 flex justify-between items-center mt-auto">
              <span className="text-xs font-black text-slate-400 uppercase tracking-widest">Total</span>
              <span className="text-xl font-black text-primary-900">KSh {fmt(struct.totalAmount)}</span>
            </div>
          </div>
        ))}
        {structures.length === 0 && (
          <div className="col-span-1 md:col-span-2 lg:col-span-3 py-12 text-center text-slate-500 bg-white/40 rounded-2xl border border-white/60">
            No fee structures yet. Click &quot;New Structure&quot; to add one.
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden my-8">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800">{editing ? "Edit Fee Structure" : "New Fee Structure"}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors" aria-label="Close">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="p-6">
              {error && <div className="mb-6 p-4 bg-red-50 text-red-600 rounded-xl text-sm font-medium border border-red-100" role="alert">{error}</div>}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="fs-name">Structure Name</label>
                  <input id="fs-name" name="name" type="text" placeholder="e.g. Grade 1 Term Fees" value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="fs-year">Academic Year</label>
                  <select id="fs-year" name="academicYearId" value={formData.academicYearId}
                    onChange={(e) => setFormData({ ...formData, academicYearId: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none bg-white">
                    <option value="">Select Academic Year</option>
                    {academicYears.map((ay) => <option key={ay.id} value={ay.id}>{ay.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2" htmlFor="fs-class">Class</label>
                  <select id="fs-class" name="classId" value={formData.classId}
                    onChange={(e) => setFormData({ ...formData, classId: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none bg-white">
                    <option value="">Select Class</option>
                    {classes.map((cls) => <option key={cls.id} value={cls.id}>{cls.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="mb-6">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-bold text-slate-800">Fee Items</h3>
                  <button type="button" onClick={() => setItems([...items, { name: "", amount: "" }])}
                    className="flex items-center gap-2 px-3 py-1.5 bg-secondary-50 text-secondary-600 hover:bg-secondary-100 rounded-lg text-sm font-bold">
                    <Plus className="w-4 h-4" /> Add Item
                  </button>
                </div>
                <div className="space-y-3">
                  {items.map((item, index) => (
                    <div key={index} className="flex gap-3 items-center">
                      <input type="text" data-item-name={index} placeholder="Item name (e.g. Tuition Fee)" value={item.name}
                        onChange={(e) => handleItemChange(index, "name", e.target.value)}
                        className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 outline-none" />
                      <div className="w-48 relative">
                        <span className="absolute left-4 top-2.5 text-slate-400 font-medium">KSh</span>
                        <input type="number" data-item-amount={index} min="0" step="0.01" value={item.amount}
                          onChange={(e) => handleItemChange(index, "amount", e.target.value)}
                          className="w-full pl-12 pr-4 py-2.5 rounded-xl border border-slate-200 outline-none" />
                      </div>
                      <button type="button" onClick={() => setItems(items.filter((_, i) => i !== index))} disabled={items.length === 1}
                        aria-label="Remove item" className="p-2.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl disabled:opacity-50">
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-4 pt-4 border-t border-slate-100 flex justify-between items-center">
                  <span className="text-sm font-bold text-slate-500">Total Amount</span>
                  <span className="text-xl font-black text-primary-900" data-testid="fs-total">KSh {fmt(total)}</span>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t border-slate-100">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-6 py-2.5 text-slate-600 font-bold hover:bg-slate-50 rounded-xl">Cancel</button>
                <button type="submit" disabled={isSubmitting}
                  className="px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-xl shadow-sm disabled:opacity-70 flex items-center gap-2">
                  {isSubmitting ? "Saving..." : editing ? "Save Changes" : "Save Structure"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
