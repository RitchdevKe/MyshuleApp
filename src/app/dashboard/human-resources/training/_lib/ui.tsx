"use client";

import React, { useState } from "react";
import { X } from "lucide-react";

export const inputCls =
  "w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900";
export const labelCls = "block text-xs font-bold text-slate-600 mb-1";
export const btnPrimary =
  "inline-flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 disabled:opacity-50 text-white rounded-xl font-bold text-sm transition-all shadow-sm";
export const btnGhost =
  "inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-xl font-bold text-sm transition-all";
export const card = "bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-sm";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h3 className="font-black text-slate-800">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100" aria-label="Close">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Banner({ msg, onClose }: { msg: { ok: boolean; text: string } | null; onClose?: () => void }) {
  if (!msg) return null;
  return (
    <div
      role={msg.ok ? "status" : "alert"}
      className={`flex items-start justify-between gap-3 px-4 py-3 rounded-2xl text-sm font-bold border ${
        msg.ok ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-rose-50 text-rose-800 border-rose-200"
      }`}
    >
      <span>{msg.text}</span>
      {onClose && (
        <button onClick={onClose} aria-label="Dismiss" className="opacity-60 hover:opacity-100">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function Stat({ label, value, icon: Icon, cls }: { label: string; value: React.ReactNode; icon: React.ElementType; cls: string }) {
  return (
    <div className={`${card} p-5 flex items-center gap-4`}>
      <div className={`p-3 rounded-2xl ${cls}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div>
        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</p>
        <p className="text-2xl font-black text-slate-800">{value}</p>
      </div>
    </div>
  );
}

/** Small modal asking for a reason (reject / cancel) or an optional note (approve). */
export function ReasonModal({
  title,
  label,
  confirmLabel,
  optional,
  onClose,
  onConfirm,
}: {
  title: string;
  label: string;
  confirmLabel: string;
  optional?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <label className={labelCls} htmlFor="reason-input">{label}</label>
      <textarea id="reason-input" className={inputCls} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      {err && <p className="text-xs font-bold text-rose-600 mt-2">{err}</p>}
      <div className="flex justify-end gap-2 mt-4">
        <button className={btnGhost} onClick={onClose} disabled={busy}>Back</button>
        <button
          className={btnPrimary}
          disabled={busy}
          onClick={async () => {
            if (!optional && reason.trim().length < 3) return setErr("Please give a reason (at least 3 characters).");
            setBusy(true);
            setErr(null);
            const e = await onConfirm(reason.trim());
            setBusy(false);
            if (e) setErr(e);
          }}
        >
          {busy ? "Saving..." : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export const statusBadge: Record<string, string> = {
  Pending: "bg-amber-100 text-amber-800",
  Approved: "bg-emerald-100 text-emerald-800",
  Rejected: "bg-rose-100 text-rose-800",
  Cancelled: "bg-slate-200 text-slate-700",
  Draft: "bg-slate-100 text-slate-700",
  Upcoming: "bg-blue-100 text-blue-800",
  Active: "bg-emerald-100 text-emerald-800",
  Completed: "bg-indigo-100 text-indigo-800",
  "Expiring soon": "bg-amber-100 text-amber-800",
  Expired: "bg-rose-100 text-rose-800",
  Revoked: "bg-slate-200 text-slate-700",
};

export function Badge({ s }: { s: string }) {
  return <span className={`inline-flex px-2.5 py-1 rounded-lg text-xs font-bold ${statusBadge[s] ?? "bg-slate-100 text-slate-700"}`}>{s}</span>;
}
