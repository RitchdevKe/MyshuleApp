"use client";

import React, { useMemo, useRef, useState, useTransition } from "react";
import { HeartPulse, Plus, Search, ShieldPlus, Activity, X, Edit, Trash, CheckCircle2, AlertCircle } from "lucide-react";
import { createBenefit, updateBenefit, deleteBenefit } from "./actions";

interface Benefit {
  id: string;
  title: string;
  provider: string;
  type: string;
  limit: string;
  status: string;
  addedBy: string | null;
}

const TYPES = ["Health", "Wellness", "Insurance", "Pension", "Other"];
const inputCls = "w-full px-4 py-2.5 bg-slate-50 border rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-900";

export default function BenefitsClient({ initialBenefits }: { initialBenefits: Benefit[] }) {
  const [benefits, setBenefits] = useState<Benefit[]>(initialBenefits);
  const [isPending, startTransition] = useTransition();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<Benefit | null>(null);
  const [formData, setFormData] = useState<Partial<Benefit>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return benefits.filter(
      (b) =>
        (typeFilter === "All" || b.type === typeFilter) &&
        (!q || b.title.toLowerCase().includes(q) || b.provider.toLowerCase().includes(q) || b.limit.toLowerCase().includes(q)),
    );
  }, [benefits, search, typeFilter]);

  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 6000);
  };

  const openModal = (b?: Benefit) => {
    setEditing(b ?? null);
    setFormData(b ? { ...b } : { type: "Health", status: "Active" });
    setFieldErrors({});
    setFormError("");
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setFieldErrors({});
    const input = { title: formData.title, provider: formData.provider, type: formData.type, limit: formData.limit, status: formData.status };
    startTransition(async () => {
      if (editing) {
        const res = await updateBenefit(editing.id, input);
        if (!res.success) {
          setFormError(res.error);
          setFieldErrors(res.fieldErrors ?? {});
          return;
        }
        setBenefits((list) =>
          list.map((b) => (b.id === editing.id ? { ...b, ...input, title: input.title!.trim(), provider: input.provider!.trim(), limit: input.limit!.trim() } as Benefit : b)),
        );
        flash(true, "Benefit updated.");
      } else {
        const res = await createBenefit(input);
        if (!res.success) {
          setFormError(res.error);
          setFieldErrors(res.fieldErrors ?? {});
          return;
        }
        const d = res.data!;
        setBenefits((list) => [{ id: d.id, title: d.title, provider: d.provider, type: d.type, limit: d.limit, status: d.status, addedBy: "You" }, ...list]);
        flash(true, `Benefit "${d.title}" added.`);
      }
      setIsModalOpen(false);
    });
  };

  const handleDelete = (b: Benefit) => {
    if (!confirm(`Delete the benefit "${b.title}"? This cannot be undone.`)) return;
    startTransition(async () => {
      const res = await deleteBenefit(b.id);
      if (!res.success) return flash(false, res.error);
      setBenefits((list) => list.filter((x) => x.id !== b.id));
      flash(true, "Benefit deleted.");
    });
  };

  const active = benefits.filter((b) => b.status === "Active");

  return (
    <div className="space-y-6">
      {notice && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
          {notice.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <Metric icon={<ShieldPlus className="w-6 h-6" />} tone="bg-primary-50 text-primary-600" label="Active Health Plans" value={active.filter((b) => b.type === "Health").length} />
        <Metric icon={<Activity className="w-6 h-6" />} tone="bg-amber-50 text-amber-600" label="Active Wellness Programs" value={active.filter((b) => b.type === "Wellness").length} />
        <Metric icon={<HeartPulse className="w-6 h-6" />} tone="bg-emerald-50 text-emerald-600" label="All Active Benefits" value={active.length} />
      </div>

      <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-2">
        <div className="flex items-center gap-2 w-full md:w-auto relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search benefits or providers..."
            className="w-full md:w-80 pl-9 pr-4 py-2.5 bg-white border border-slate-200/60 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-900 shadow-sm"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by type"
            className="px-4 py-2.5 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
          >
            <option value="All">All types</option>
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <button onClick={() => openModal()} className="flex items-center gap-2 px-4 py-2.5 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20">
            <Plus className="w-4 h-4" />
            New Benefit
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white/80 border border-dashed border-slate-300 rounded-3xl p-10 text-center text-slate-500 font-medium">
          {benefits.length === 0 ? "No benefits set up yet. Click \"New Benefit\" to add the first health plan or wellness program." : "No benefits match your search or filter."}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((benefit) => {
            const Icon = benefit.type === "Health" ? ShieldPlus : Activity;
            const bgClass = benefit.type === "Health" ? "bg-blue-50 text-blue-600" : "bg-amber-50 text-amber-600";
            return (
              <div key={benefit.id} data-benefit={benefit.title} className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-6 hover:shadow-xl transition-all duration-300 group flex flex-col">
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-4">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${bgClass}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`px-2 py-0.5 text-[10px] font-black uppercase tracking-wider rounded-md ${bgClass}`}>{benefit.type}</span>
                        <span className={`px-2 py-0.5 text-[10px] font-black uppercase tracking-wider rounded-md ${benefit.status === "Active" ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}>
                          {benefit.status}
                        </span>
                      </div>
                      <h3 className="font-black text-lg text-slate-800 leading-tight">{benefit.title}</h3>
                      <p className="text-xs font-bold text-slate-400 mt-0.5">
                        Provider: <span className="text-slate-600">{benefit.provider}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => openModal(benefit)} title="Edit benefit" aria-label="Edit benefit" className="text-slate-400 hover:text-primary-600 transition-colors">
                      <Edit className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDelete(benefit)} disabled={isPending} title="Delete benefit" aria-label="Delete benefit" className="text-slate-400 hover:text-rose-600 transition-colors">
                      <Trash className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="bg-slate-50 rounded-2xl p-4 flex-grow">
                  <p className="text-xs font-bold text-slate-400 mb-1 uppercase tracking-wider">Coverage / Limit</p>
                  <p className="font-bold text-slate-700 text-sm">{benefit.limit}</p>
                </div>
                {benefit.addedBy && <p className="text-[11px] font-medium text-slate-400 mt-3">Added by {benefit.addedBy}</p>}
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center">
              <h2 className="text-lg font-bold text-slate-800">{editing ? "Edit Benefit" : "New Benefit"}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors" aria-label="Close">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleSave} noValidate className="p-6 space-y-4">
              {formError && <p className="text-sm font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">{formError}</p>}
              <Field label="Benefit name" error={fieldErrors.title}>
                <input name="title" type="text" value={formData.title || ""} onChange={(e) => setFormData({ ...formData, title: e.target.value })} className={`${inputCls} ${fieldErrors.title ? "border-rose-400" : "border-slate-200"}`} />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Provider" error={fieldErrors.provider}>
                  <input name="provider" type="text" value={formData.provider || ""} onChange={(e) => setFormData({ ...formData, provider: e.target.value })} className={`${inputCls} ${fieldErrors.provider ? "border-rose-400" : "border-slate-200"}`} />
                </Field>
                <Field label="Type" error={fieldErrors.type}>
                  <select name="type" value={formData.type || "Health"} onChange={(e) => setFormData({ ...formData, type: e.target.value })} className={`${inputCls} border-slate-200`}>
                    {TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Coverage / Limit" error={fieldErrors.limit}>
                  <input name="limit" type="text" placeholder="e.g. KES 500,000 / yr" value={formData.limit || ""} onChange={(e) => setFormData({ ...formData, limit: e.target.value })} className={`${inputCls} ${fieldErrors.limit ? "border-rose-400" : "border-slate-200"}`} />
                </Field>
                <Field label="Status" error={fieldErrors.status}>
                  <select name="status" value={formData.status || "Active"} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={`${inputCls} border-slate-200`}>
                    <option>Active</option>
                    <option>Inactive</option>
                  </select>
                </Field>
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={isPending} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 disabled:opacity-60 rounded-xl shadow-sm shadow-primary-900/20 transition-all">
                  {isPending ? "Saving..." : "Save Benefit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Metric({ icon, tone, label, value }: { icon: React.ReactNode; tone: string; label: string; value: number }) {
  return (
    <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
      <div className={`p-3 rounded-2xl ${tone}`}>{icon}</div>
      <div>
        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</p>
        <p className="text-2xl font-black text-slate-800">{value}</p>
      </div>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{label}</label>
      {children}
      {error && <p className="text-xs font-bold text-rose-600 mt-1">{error}</p>}
    </div>
  );
}
