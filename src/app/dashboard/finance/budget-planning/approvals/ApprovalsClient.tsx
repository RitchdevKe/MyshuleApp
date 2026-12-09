"use client";

import React, { useState } from "react";
import { Check, X } from "lucide-react";
import { useRunner, Notice, StatusBadge, input, fmt } from "../_lib/ui";
import { decideApproval } from "./actions";

type Approval = { id: string; budgetName: string; financialYear: string; amount: number; departments: string; requestedBy: string; requestedAt: string; status: string; decidedBy: string | null; decidedAt: string | null; notes: string | null };

export default function ApprovalsClient({ approvals }: { approvals: Approval[] }) {
  const { pending, notice, setNotice, run } = useRunner();
  const [filter, setFilter] = useState("PENDING");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const shown = approvals.filter((a) => filter === "ALL" || a.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800">Budget Approvals</h2>
          <p className="text-sm font-medium text-slate-500 mt-1">Budgets submitted from Budget Overview wait here. Rejecting needs a reason.</p>
        </div>
        <div className="flex gap-1">
          {["PENDING", "APPROVED", "REJECTED", "ALL"].map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`px-3 py-2 rounded-xl text-xs font-bold ${filter === f ? "bg-primary-900 text-white" : "bg-slate-100 text-slate-700"}`}>
              {f.charAt(0) + f.slice(1).toLowerCase()} ({approvals.filter((a) => f === "ALL" || a.status === f).length})
            </button>
          ))}
        </div>
      </div>

      <Notice notice={notice} onClose={() => setNotice(null)} />

      <div className="space-y-3">
        {shown.map((a) => (
          <div key={a.id} data-approval={a.budgetName} className="p-5 bg-white rounded-2xl border border-slate-200">
            <div className="flex flex-col md:flex-row justify-between gap-3">
              <div>
                <div className="flex items-center gap-2"><h3 className="font-black text-slate-800">{a.budgetName}</h3><StatusBadge status={a.status} /></div>
                <p className="text-sm text-slate-600 mt-1">{a.financialYear} • KSh {fmt(a.amount)}</p>
                {a.departments && <p className="text-xs text-slate-500 mt-1">{a.departments}</p>}
                <p className="text-xs text-slate-500 mt-1">Requested by {a.requestedBy} on {new Date(a.requestedAt).toLocaleString("en-KE")}</p>
                {a.decidedAt && <p className="text-xs text-slate-500" data-decided>{a.status === "APPROVED" ? "Approved" : "Rejected"} by {a.decidedBy ?? "-"} on {new Date(a.decidedAt).toLocaleString("en-KE")}</p>}
                {a.notes && <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{a.notes}</p>}
              </div>
              {a.status === "PENDING" && (
                <div className="flex flex-col gap-2 md:w-72">
                  <input aria-label="Decision notes" className={input} placeholder="Notes (required to reject)" value={notes[a.id] ?? ""} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
                  <div className="flex gap-2">
                    <button disabled={pending} onClick={() => run(() => decideApproval(a.id, "APPROVED", notes[a.id] ?? ""))} className="flex-1 flex items-center justify-center gap-1 py-2 bg-emerald-600 text-white rounded-xl text-sm font-bold disabled:opacity-60"><Check className="w-4 h-4" /> Approve</button>
                    <button disabled={pending} onClick={() => run(() => decideApproval(a.id, "REJECTED", notes[a.id] ?? ""))} className="flex-1 flex items-center justify-center gap-1 py-2 bg-rose-600 text-white rounded-xl text-sm font-bold disabled:opacity-60"><X className="w-4 h-4" /> Reject</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {shown.length === 0 && <div className="py-12 text-center text-slate-500">No {filter === "ALL" ? "" : filter.toLowerCase()} approval requests.</div>}
      </div>
    </div>
  );
}
