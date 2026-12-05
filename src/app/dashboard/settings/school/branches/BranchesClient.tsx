"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Network, Plus, Trash2, Building, CheckSquare, Square, Pencil } from "lucide-react";
import { createBranch, deleteBranch, updateBranch } from "../actions";

const AVAILABLE_LEVELS = [
  { id: "PRE_PRIMARY", label: "Pre-Primary" },
  { id: "PRIMARY", label: "Primary" },
  { id: "JUNIOR", label: "Junior Secondary" },
  { id: "SENIOR", label: "Senior Secondary" },
];

const EMPTY = { name: "", levelTypes: [] as string[], address: "", head: "", capacity: "" };

export default function BranchesClient({ branches }: { branches: any[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const toggleLevel = (id: string) => {
    setForm((prev) => ({
      ...prev,
      levelTypes: prev.levelTypes.includes(id) ? prev.levelTypes.filter((l) => l !== id) : [...prev.levelTypes, id],
    }));
  };

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY);
    setError("");
    setShowModal(true);
  };

  const openEdit = (branch: any) => {
    setEditingId(branch.id);
    setForm({
      name: branch.name || "",
      levelTypes: branch.levelTypes || [],
      address: branch.address || "",
      head: branch.head || "",
      capacity: branch.capacity != null ? String(branch.capacity) : "",
    });
    setError("");
    setShowModal(true);
  };

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3000);
  };

  const handleSubmit = () => {
    if (!form.name.trim() || form.levelTypes.length === 0) return;
    setError("");
    startTransition(async () => {
      const payload = { ...form, levelTypes: form.levelTypes as any[] };
      const res = editingId ? await updateBranch(editingId, payload) : await createBranch(payload);
      if (!res?.success) {
        setError((res as any)?.error || "Failed to save branch");
        return;
      }
      setShowModal(false);
      setForm(EMPTY);
      router.refresh();
      flash(editingId ? "Branch updated." : "Branch added.");
    });
  };

  const handleDelete = (id: string) => {
    if (!confirm("Are you sure you want to delete this branch?")) return;
    startTransition(async () => {
      const res = await deleteBranch(id);
      if (!res?.success) {
        alert((res as any)?.error || "Failed to delete branch");
        return;
      }
      router.refresh();
      flash("Branch deleted.");
    });
  };

  const inputCls =
    "w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:border-primary-500 focus:bg-white transition-all";

  return (
    <div className="p-6 md:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Network className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-black text-slate-800">Campuses & Branches</h3>
            <p className="text-sm font-medium text-slate-500">Manage the physical locations of your school.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {notice && <span className="text-sm font-bold text-emerald-600">{notice}</span>}
          <button
            onClick={openAdd}
            className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-700 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Branch
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {branches.map((branch) => (
          <div key={branch.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm group relative">
            <div className="flex justify-between items-start mb-4">
              <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-500">
                <Building className="w-5 h-5" />
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => openEdit(branch)}
                  disabled={isPending}
                  title="Edit branch"
                  aria-label={`Edit ${branch.name}`}
                  className="text-slate-400 hover:text-primary-600 transition-colors p-1 disabled:opacity-50"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(branch.id)}
                  disabled={isPending}
                  title="Delete branch"
                  aria-label={`Delete ${branch.name}`}
                  className="text-slate-400 hover:text-red-500 transition-colors p-1 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <h4 className="text-lg font-black text-slate-800 mb-1">{branch.name}</h4>
            {(branch.address || branch.head) && (
              <p className="text-xs font-medium text-slate-500 mb-2">
                {[branch.address, branch.head && `Head: ${branch.head}`].filter(Boolean).join(" · ")}
              </p>
            )}
            <div className="flex flex-wrap gap-2 mt-2">
              {branch.levelTypes?.map((lt: string) => (
                <span key={lt} className="px-2 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded">
                  {lt.replace("_", " ")}
                </span>
              ))}
            </div>
            {branch._count && (
              <p className="text-xs font-medium text-slate-400 mt-3">
                {branch._count.classes} class(es){branch.capacity ? ` · capacity ${branch.capacity}` : ""}
              </p>
            )}
          </div>
        ))}
        {branches.length === 0 && (
          <div className="col-span-full p-8 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 font-medium">
            No branches found. Add your first campus!
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="text-lg font-black text-slate-800">{editingId ? "Edit Branch" : "Add New Branch"}</h3>
            </div>
            <div className="p-6 space-y-5 overflow-y-auto">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Branch Name</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Main Campus"
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Branch Head</label>
                  <input type="text" value={form.head} onChange={(e) => setForm({ ...form, head: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Capacity</label>
                  <input
                    type="number"
                    min={0}
                    value={form.capacity}
                    onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Address</label>
                <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-3">Available Levels in this Branch</label>
                <div className="space-y-3">
                  {AVAILABLE_LEVELS.map((lvl) => (
                    <div
                      key={lvl.id}
                      onClick={() => toggleLevel(lvl.id)}
                      className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${form.levelTypes.includes(lvl.id) ? "bg-primary-50 border-primary-200" : "hover:bg-slate-50 border-slate-200"}`}
                    >
                      {form.levelTypes.includes(lvl.id) ? (
                        <CheckSquare className="w-5 h-5 text-primary-500" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-300" />
                      )}
                      <span className="font-bold text-sm">{lvl.label}</span>
                    </div>
                  ))}
                </div>
              </div>
              {error && <p className="text-sm font-bold text-red-600">{error}</p>}
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3 justify-end">
              <button
                onClick={() => setShowModal(false)}
                disabled={isPending}
                className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={isPending || !form.name.trim() || form.levelTypes.length === 0}
                className="px-5 py-2.5 text-sm font-bold text-white bg-primary-600 hover:bg-primary-700 rounded-xl transition-colors shadow-sm disabled:opacity-50"
              >
                {isPending ? "Saving..." : editingId ? "Save Changes" : "Add Branch"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
