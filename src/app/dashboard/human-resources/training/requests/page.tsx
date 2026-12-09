"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Check, X, Clock, FileText, CheckCircle2, TrendingUp, Plus, Pencil, Trash2, Ban } from "lucide-react";
import {
  getRequestsData,
  applyTraining,
  updateTrainingRequest,
  approveTrainingRequest,
  rejectTrainingRequest,
  cancelTrainingRequest,
  deleteTrainingRequest,
  type RequestInput,
} from "@/app/actions/hr/training";
import { fmtDay, fmtKes, notifyChanged } from "../_lib/shared";
import { Modal, Banner, Stat, Badge, ReasonModal, inputCls, labelCls, btnPrimary, btnGhost, card } from "../_lib/ui";

type Data = Awaited<ReturnType<typeof getRequestsData>>;
type Req = Data["requests"][number];
const FILTERS = ["All", "Pending", "Approved", "Rejected", "Cancelled"] as const;

export default function RequestsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<{ edit?: Req } | null>(null);
  const [decision, setDecision] = useState<{ kind: "approve" | "reject" | "cancel"; req: Req } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getRequestsData());
      setLoadErr(null);
    } catch (e) {
      console.error(e);
      setLoadErr("Could not load training requests.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const after = async (text: string) => {
    setMsg({ ok: true, text });
    notifyChanged();
    await load();
  };

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.requests.filter(
      (r) => (filter === "All" || r.status === filter) && (!s || `${r.staffName} ${r.jobTitle} ${r.courseTitle} ${r.provider}`.toLowerCase().includes(s)),
    );
  }, [data, q, filter]);

  const stats = useMemo(() => {
    const rs = data?.requests ?? [];
    return {
      total: rs.length,
      pending: rs.filter((r) => r.status === "Pending").length,
      approved: rs.filter((r) => r.status === "Approved").length,
      cost: rs.filter((r) => r.status === "Approved").reduce((n, r) => n + r.cost, 0),
    };
  }, [data]);

  const onDelete = async (r: Req) => {
    if (!confirm(`Delete ${r.staffName}'s request for "${r.courseTitle}"? This cannot be undone.`)) return;
    setBusyId(r.id);
    const res = await deleteTrainingRequest(r.id);
    setBusyId(null);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setData((d) => (d ? { ...d, requests: d.requests.filter((x) => x.id !== r.id) } : d));
    setMsg({ ok: true, text: "Request deleted." });
    notifyChanged();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Stat label="Total Requests" value={data ? stats.total : "..."} icon={FileText} cls="bg-primary-50 text-primary-600" />
        <Stat label="Pending" value={data ? stats.pending : "..."} icon={Clock} cls="bg-amber-50 text-amber-600" />
        <Stat label="Approved" value={data ? stats.approved : "..."} icon={CheckCircle2} cls="bg-emerald-50 text-emerald-600" />
        <Stat label="Approved Cost" value={data ? fmtKes(stats.cost) : "..."} icon={TrendingUp} cls="bg-indigo-50 text-indigo-600" />
      </div>

      <Banner msg={msg} onClose={() => setMsg(null)} />
      {loadErr && <Banner msg={{ ok: false, text: loadErr }} />}

      <div className={`${card} overflow-hidden`}>
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div>
            <h2 className="text-lg font-black text-slate-800">Training Requests & Approvals</h2>
            <p className="text-sm text-slate-500">Staff apply for school programmes or external courses. Approving a programme request enrols the staff member.</p>
          </div>
          <button onClick={() => setForm({})} className={btnPrimary} disabled={!data}>
            <Plus className="w-4 h-4" /> New Request
          </button>
        </div>
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by employee, role, or course..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value as (typeof FILTERS)[number])} className={`${inputCls} md:w-48 bg-white font-bold`}>
            {FILTERS.map((f) => <option key={f} value={f}>{f === "All" ? "All statuses" : f}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-5">Employee</th>
                <th className="py-3 px-5">Course</th>
                <th className="py-3 px-5">Cost</th>
                <th className="py-3 px-5">Requested</th>
                <th className="py-3 px-5">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {!data && !loadErr ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">Loading requests...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">{data?.requests.length ? "No requests match your search or filter." : "No training requests yet."}</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/50 align-top" data-request-id={r.id}>
                    <td className="py-3 px-5">
                      <p className="font-bold text-slate-800">{r.staffName}</p>
                      <p className="text-xs text-slate-500">{r.jobTitle}</p>
                    </td>
                    <td className="py-3 px-5">
                      <p className="font-bold text-slate-800">{r.courseTitle}</p>
                      <p className="text-xs text-slate-500">{r.provider || "Provider not given"}</p>
                    </td>
                    <td className="py-3 px-5 font-bold text-slate-700">{fmtKes(r.cost)}</td>
                    <td className="py-3 px-5 text-slate-600">
                      {fmtDay(r.date)}
                      {r.addedBy && <p className="text-xs text-slate-400">by {r.addedBy}</p>}
                    </td>
                    <td className="py-3 px-5">
                      <Badge s={r.status} />
                      {r.status !== "Pending" && (r.decidedBy || r.decisionNote) && (
                        <p className="text-xs text-slate-500 mt-1 max-w-[220px]">
                          {r.decidedBy && <>by {r.decidedBy}{r.decidedAt ? `, ${fmtDay(r.decidedAt)}` : ""}</>}
                          {r.decisionNote && <span className="block italic">&ldquo;{r.decisionNote}&rdquo;</span>}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-5">
                      <div className="flex justify-end gap-1">
                        {r.status === "Pending" && (
                          <>
                            <button onClick={() => setDecision({ kind: "approve", req: r })} className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg" title="Approve" aria-label="Approve"><Check className="w-4 h-4" /></button>
                            <button onClick={() => setDecision({ kind: "reject", req: r })} className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg" title="Reject" aria-label="Reject"><X className="w-4 h-4" /></button>
                            <button onClick={() => setForm({ edit: r })} className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg" title="Edit" aria-label="Edit"><Pencil className="w-4 h-4" /></button>
                          </>
                        )}
                        {r.status === "Approved" && (
                          <button onClick={() => setDecision({ kind: "cancel", req: r })} className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg" title="Cancel enrolment" aria-label="Cancel"><Ban className="w-4 h-4" /></button>
                        )}
                        {r.status !== "Approved" && (
                          <button onClick={() => onDelete(r)} disabled={busyId === r.id} className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-50" title="Delete" aria-label="Delete"><Trash2 className="w-4 h-4" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {form && data && (
        <RequestForm
          edit={form.edit}
          data={data}
          onClose={() => setForm(null)}
          onSaved={async (text) => {
            setForm(null);
            await after(text);
          }}
        />
      )}

      {decision && (
        <ReasonModal
          title={decision.kind === "approve" ? "Approve request" : decision.kind === "reject" ? "Reject request" : "Cancel enrolment"}
          label={
            decision.kind === "approve"
              ? `Optional note for ${decision.req.staffName} (${decision.req.courseTitle})`
              : `Reason for ${decision.kind === "reject" ? "rejecting" : "cancelling"} ${decision.req.staffName}'s request`
          }
          confirmLabel={decision.kind === "approve" ? "Approve" : decision.kind === "reject" ? "Reject" : "Cancel enrolment"}
          optional={decision.kind === "approve"}
          onClose={() => setDecision(null)}
          onConfirm={async (reason) => {
            const id = decision.req.id;
            const r =
              decision.kind === "approve"
                ? await approveTrainingRequest(id, reason)
                : decision.kind === "reject"
                  ? await rejectTrainingRequest(id, reason)
                  : await cancelTrainingRequest(id, reason);
            if (!r.ok) return r.error;
            setDecision(null);
            await after(r.message ?? "Saved.");
            return null;
          }}
        />
      )}
    </div>
  );
}

function RequestForm({
  edit,
  data,
  onClose,
  onSaved,
}: {
  edit?: Req;
  data: Data;
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
}) {
  const editProgram = edit?.internal ? data.programs.find((p) => p.title === edit.courseTitle) : undefined;
  const [kind, setKind] = useState<"program" | "external">(edit ? (edit.internal ? "program" : "external") : data.programs.length ? "program" : "external");
  const [f, setF] = useState<RequestInput>({
    staffId: edit?.staffId ?? data.myStaffId ?? "",
    programId: editProgram?.id ?? "",
    courseTitle: edit && !edit.internal ? edit.courseTitle : "",
    provider: edit && !edit.internal ? edit.provider : "",
    cost: edit?.cost ?? 0,
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof RequestInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.staffId) return setErr("Choose the staff member.");
    if (kind === "program" && !f.programId) return setErr("Choose a programme.");
    if (kind === "external" && (f.courseTitle ?? "").trim().length < 3) return setErr("Course title must be at least 3 characters.");
    const cost = Number(f.cost);
    if (f.cost === "" || !Number.isFinite(cost) || cost < 0) return setErr("Cost must be 0 or more.");
    setBusy(true);
    setErr(null);
    const input: RequestInput = kind === "program" ? { staffId: f.staffId, programId: f.programId, cost } : { staffId: f.staffId, courseTitle: f.courseTitle, provider: f.provider, cost };
    const r = edit ? await updateTrainingRequest(edit.id, input) : await applyTraining(input);
    if (!r.ok) {
      setBusy(false);
      return setErr(r.error);
    }
    await onSaved(edit ? "Request updated." : "Request submitted for approval.");
  };

  return (
    <Modal title={edit ? "Edit Training Request" : "New Training Request"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className={labelCls} htmlFor="rq-staff">Staff member</label>
          <select id="rq-staff" className={inputCls} value={f.staffId} onChange={set("staffId")}>
            <option value="">Select staff member...</option>
            {data.staff.map((s) => <option key={s.id} value={s.id}>{s.name} - {s.jobTitle}</option>)}
          </select>
        </div>
        <div className="flex gap-4 text-sm font-bold text-slate-700">
          <label className="flex items-center gap-2"><input type="radio" name="rq-kind" checked={kind === "program"} onChange={() => setKind("program")} /> School programme</label>
          <label className="flex items-center gap-2"><input type="radio" name="rq-kind" checked={kind === "external"} onChange={() => setKind("external")} /> External course</label>
        </div>
        {kind === "program" ? (
          <div>
            <label className={labelCls} htmlFor="rq-program">Programme</label>
            <select id="rq-program" className={inputCls} value={f.programId} onChange={set("programId")}>
              <option value="">Select programme...</option>
              {data.programs.map((p) => <option key={p.id} value={p.id}>{p.title} ({fmtDay(p.startDate)} - {fmtDay(p.endDate)})</option>)}
            </select>
            {data.programs.length === 0 && <p className="text-xs text-slate-500 mt-1">No open programmes. Create one under Programs first.</p>}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls} htmlFor="rq-course">Course title</label>
              <input id="rq-course" className={inputCls} value={f.courseTitle} onChange={set("courseTitle")} maxLength={150} />
            </div>
            <div>
              <label className={labelCls} htmlFor="rq-provider">Provider</label>
              <input id="rq-provider" className={inputCls} value={f.provider} onChange={set("provider")} maxLength={150} placeholder="e.g. KEMI, TSC" />
            </div>
          </div>
        )}
        <div>
          <label className={labelCls} htmlFor="rq-cost">Cost (KES)</label>
          <input id="rq-cost" type="number" min={0} step="0.01" className={inputCls} value={f.cost} onChange={set("cost")} />
        </div>
        {err && <p role="alert" className="text-sm font-bold text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnGhost} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Saving..." : edit ? "Save Changes" : "Submit Request"}</button>
        </div>
      </form>
    </Modal>
  );
}
