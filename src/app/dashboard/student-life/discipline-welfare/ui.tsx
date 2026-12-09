"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle, X } from "lucide-react";

export type StudentOption = { id: string; name: string; admissionNumber: string; className: string };
export type StaffOption = { id: string; name: string; jobTitle: string };

/** Tell the Discipline & Welfare header to reload its counts. */
export function notifyChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("discipline:changed"));
}

export const inputCls =
  "w-full bg-slate-50 border rounded-xl px-3 py-2 text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500";

export function fieldCls(err?: string) {
  return `${inputCls} ${err ? "border-rose-400 bg-rose-50/40" : "border-slate-200"}`;
}

export function Field({ label, error, children, hint }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">{label}</label>
      {children}
      {error ? <p className="mt-1 text-xs font-semibold text-rose-600">{error}</p> : hint ? <p className="mt-1 text-[11px] text-slate-400">{hint}</p> : null}
    </div>
  );
}

/** Searchable student select limited to the school's active students (passed in from the server). */
export function StudentPicker({
  students,
  value,
  onChange,
  error,
  extra,
}: {
  students: StudentOption[];
  value: string;
  onChange: (id: string) => void;
  error?: string;
  /** A student not in the active list (e.g. an existing record for a transferred student). */
  extra?: StudentOption | null;
}) {
  const [q, setQ] = useState("");
  const all = useMemo(() => (extra && !students.some((s) => s.id === extra.id) ? [extra, ...students] : students), [students, extra]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = t ? all.filter((s) => `${s.name} ${s.admissionNumber} ${s.className}`.toLowerCase().includes(t)) : all;
    const sel = all.find((s) => s.id === value);
    return sel && !list.includes(sel) ? [sel, ...list] : list;
  }, [all, q, value]);
  return (
    <div className="space-y-1.5">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, admission no. or class..." className={`${inputCls} border-slate-200`} aria-label="Search students" />
      <select name="studentId" value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls(error)}>
        <option value="">{shown.length ? `Select student (${shown.length})` : "No matching students"}</option>
        {shown.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} ({s.admissionNumber}){s.className ? ` - ${s.className}` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Banner({ msg, onClose }: { msg: { type: "ok" | "err"; text: string } | null; onClose: () => void }) {
  if (!msg) return null;
  const ok = msg.type === "ok";
  return (
    <div role={ok ? "status" : "alert"} className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-sm font-bold ${ok ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-rose-50 border-rose-200 text-rose-700"}`}>
      <span className="flex items-center gap-2">
        {ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
        {msg.text}
      </span>
      <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/60" aria-label="Dismiss">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function ModalShell({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`bg-white rounded-3xl p-6 w-full ${wide ? "max-w-2xl" : "max-w-lg"} shadow-xl max-h-[92vh] overflow-y-auto`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-black text-slate-800">{title}</h3>
          <button type="button" onClick={onClose} className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Local YYYY-MM-DD for an ISO timestamp (or today). */
export function dayInput(iso?: string) {
  const d = iso ? new Date(iso) : new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function timeInput(iso?: string) {
  const d = iso ? new Date(iso) : new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
