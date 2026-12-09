"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

export type Res = { success: true; message: string } | { success: false; error: string; fieldErrors?: Record<string, string> };
export const input = "w-full px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary-500";
export const fmt = (n: number) => n.toLocaleString("en-KE", { maximumFractionDigits: 2 });

/** Runs a server action, shows its message, keeps field errors, refreshes the page on success. */
export function useRunner() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setErrors({});
      let res: Res;
      try { res = await fn(); } catch { res = { success: false, error: "The server did not respond. Please try again." }; }
      if (res.success) { setErrors({}); setNotice({ ok: true, text: res.message }); after?.(); router.refresh(); }
      else { setErrors(res.fieldErrors ?? {}); setNotice({ ok: false, text: res.error }); }
    });
  return { pending, notice, setNotice, errors, run };
}

export function Notice({ notice, onClose }: { notice: { ok: boolean; text: string } | null; onClose: () => void }) {
  if (!notice) return null;
  return (
    <div role="status" data-notice={notice.ok ? "ok" : "error"} className={`flex justify-between items-center px-4 py-3 rounded-xl text-sm font-bold ${notice.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
      <span>{notice.text}</span><button onClick={onClose} aria-label="Dismiss"><X className="w-4 h-4" /></button>
    </div>
  );
}

export function Field({ id, title, errors, children }: { id: string; title: string; errors: Record<string, string>; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">{title}</label>
      {children}
      {errors[id] && <p className="text-xs font-semibold text-rose-600 mt-1" data-error={id}>{errors[id]}</p>}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const c: Record<string, string> = { DRAFT: "bg-slate-100 text-slate-700", PENDING_APPROVAL: "bg-amber-100 text-amber-700", PENDING: "bg-amber-100 text-amber-700", APPROVED: "bg-emerald-100 text-emerald-700", ACTIVE: "bg-emerald-100 text-emerald-700", REJECTED: "bg-rose-100 text-rose-700", CLOSED: "bg-slate-200 text-slate-600" };
  return <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase ${c[status] ?? "bg-slate-100"}`} data-status={status}>{status.replace("_", " ")}</span>;
}
