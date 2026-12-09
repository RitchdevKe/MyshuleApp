"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Download, Plus, Search } from "lucide-react";
import { getLeaveBalancesData, setLeaveEntitlement } from "@/app/actions/hr/attendance-leave";
import { TRACKED_LEAVE_TYPES, notifyChanged } from "../_lib/shared";
import { Modal, Banner, inputCls, labelCls, btnPrimary, btnGhost, deptLabel } from "../_lib/ui";

type Data = Awaited<ReturnType<typeof getLeaveBalancesData>>;
type Bal = Data["balances"][number];

export default function LeaveBalancesPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [onlySet, setOnlySet] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [edit, setEdit] = useState<{ staffId: string; type: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getLeaveBalancesData());
      setLoadErr(null);
    } catch (e) {
      console.error(e);
      setLoadErr("Could not load leave balances.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const byKey = useMemo(() => new Map((data?.balances ?? []).map((b) => [`${b.staffId}|${b.type}`, b])), [data]);
  const staff = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    const withBal = new Set(data.balances.map((b) => b.staffId));
    return data.staff.filter(
      (x) => (!s || `${x.name} ${x.employeeNumber}`.toLowerCase().includes(s)) && (!dept || x.department === dept) && (!onlySet || withBal.has(x.id)),
    );
  }, [data, q, dept, onlySet]);
  const totals = useMemo(() => {
    const t = { allocated: 0, used: 0, pending: 0 };
    data?.balances.forEach((b) => { t.allocated += b.allocated; t.used += b.used; t.pending += b.pending; });
    return t;
  }, [data]);

  function exportCsv() {
    if (!data) return;
    const head = ["Staff", "Employee No", "Department", ...TRACKED_LEAVE_TYPES.flatMap((t) => [`${t} entitled`, `${t} used`, `${t} remaining`])];
    const lines = staff.map((s) => [
      s.name, s.employeeNumber, deptLabel(s.department),
      ...TRACKED_LEAVE_TYPES.flatMap((t) => { const b = byKey.get(`${s.id}|${t}`); return b ? [String(b.allocated), String(b.used), String(b.remaining)] : ["", "", ""]; }),
    ]);
    const csv = [head, ...lines].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `leave-balances-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-6">
      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4 flex flex-col md:flex-row justify-between gap-3">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className={`${inputCls} pl-9`} placeholder="Search staff" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search staff" />
          </div>
          <select className={`${inputCls} w-auto`} value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department">
            <option value="">All Departments</option>
            {["ACADEMICS", "ADMINISTRATION", "TRANSPORT", "KITCHEN", "SUPPORT"].map((d) => <option key={d} value={d}>{deptLabel(d)}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm font-bold text-slate-600">
            <input type="checkbox" checked={onlySet} onChange={(e) => setOnlySet(e.target.checked)} /> Only staff with entitlements
          </label>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={exportCsv} disabled={!data || staff.length === 0}>
            <Download className="w-4 h-4" /> Export Balances
          </button>
          <button className={btnPrimary} onClick={() => { setMsg(null); setEdit({ staffId: "", type: "Annual" }); }}>
            <Plus className="w-4 h-4" /> Set Entitlement
          </button>
        </div>
      </div>

      <Banner msg={msg} />

      {data && (
        <div className="grid grid-cols-3 gap-4">
          {[["Days entitled", totals.allocated], ["Days taken (approved)", totals.used], ["Days pending approval", totals.pending]].map(([l, v]) => (
            <div key={l} className="bg-white/80 rounded-2xl border border-slate-200/80 p-4">
              <p className="text-2xl font-black text-slate-800">{v}</p>
              <p className="text-xs font-bold text-slate-500">{l}</p>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-x-auto">
        {loadErr ? (
          <p className="p-8 text-center text-sm font-bold text-rose-600">{loadErr}</p>
        ) : !data ? (
          <p className="p-8 text-center text-sm text-slate-500">Loading leave balances...</p>
        ) : staff.length === 0 ? (
          <div className="p-10 text-center">
            <Activity className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="font-bold text-slate-700">No staff match these filters</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-black text-slate-500 uppercase">
              <tr>
                <th className="text-left p-3">Staff</th>
                {TRACKED_LEAVE_TYPES.map((t) => <th key={t} className="p-3 text-center">{t}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staff.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/50" data-staff-id={s.id}>
                  <td className="p-3">
                    <p className="font-bold text-slate-800">{s.name}</p>
                    <p className="text-[11px] text-slate-400">{s.employeeNumber} · {deptLabel(s.department)}</p>
                  </td>
                  {TRACKED_LEAVE_TYPES.map((t) => {
                    const b = byKey.get(`${s.id}|${t}`);
                    return (
                      <td key={t} className="p-2 text-center">
                        <button
                          onClick={() => { setMsg(null); setEdit({ staffId: s.id, type: t }); }}
                          className="w-full rounded-xl px-2 py-1.5 hover:bg-primary-50"
                          title={b ? `Entitled ${b.allocated}, used ${b.used}, pending ${b.pending}${b.updatedBy ? ` · last set by ${b.updatedBy}` : ""}` : "Set entitlement"}
                          aria-label={`${t} leave for ${s.name}`}
                        >
                          {b ? (
                            <>
                              <span className={`font-black ${b.remaining <= 0 ? "text-rose-600" : "text-slate-800"}`}>{b.remaining}</span>
                              <span className="text-slate-400"> / {b.allocated}</span>
                              {b.pending > 0 && <span className="block text-[10px] font-bold text-amber-600">{b.pending} pending</span>}
                            </>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-slate-400">Cells show remaining / entitled working days. Click a cell to set the entitlement for the current leave year.</p>

      {edit && data && (
        <EntitlementModal
          data={data}
          init={edit}
          byKey={byKey}
          onClose={() => setEdit(null)}
          onSaved={async (text) => { setEdit(null); setMsg({ ok: true, text }); notifyChanged(); await load(); }}
        />
      )}
    </div>
  );
}

function EntitlementModal({
  data, init, byKey, onClose, onSaved,
}: {
  data: Data; init: { staffId: string; type: string }; byKey: Map<string, Bal>;
  onClose: () => void; onSaved: (text: string) => Promise<void>;
}) {
  const [staffId, setStaffId] = useState(init.staffId);
  const [type, setType] = useState(init.type);
  const cur = byKey.get(`${staffId}|${type}`);
  const [allocated, setAllocated] = useState(String(cur?.allocated ?? 21));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setAllocated(String(byKey.get(`${staffId}|${type}`)?.allocated ?? "")); }, [staffId, type, byKey]);

  async function save() {
    const n = Number(allocated);
    if (!staffId) return setErr("Choose a staff member.");
    if (allocated.trim() === "" || !Number.isInteger(n) || n < 0 || n > 365) return setErr("Enter a whole number of days between 0 and 365.");
    if (cur && n < cur.used) return setErr(`Cannot be below the ${cur.used} day(s) already taken.`);
    setBusy(true);
    setErr(null);
    const res = await setLeaveEntitlement({ staffId, type, allocated: n });
    setBusy(false);
    if (!res.ok) return setErr(res.error);
    const name = data.staff.find((s) => s.id === staffId)?.name ?? "staff member";
    await onSaved(`${type} leave entitlement for ${name} set to ${n} day(s).`);
  }

  return (
    <Modal title="Set Leave Entitlement" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className={labelCls} htmlFor="ent-staff">Staff member</label>
          <select id="ent-staff" className={inputCls} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">Select staff...</option>
            {data.staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.employeeNumber})</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="ent-type">Leave type</label>
          <select id="ent-type" className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
            {TRACKED_LEAVE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="ent-days">Entitled working days (this leave year)</label>
          <input id="ent-days" type="number" min={0} max={365} step={1} className={inputCls} value={allocated} onChange={(e) => setAllocated(e.target.value)} />
          {cur && <p className="text-xs text-slate-500 mt-1">Used {cur.used} · remaining {cur.remaining} · pending {cur.pending}</p>}
        </div>
        {err && <p role="alert" className="text-sm font-bold text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button className={btnGhost} onClick={onClose} disabled={busy}>Close</button>
          <button className={btnPrimary} onClick={save} disabled={busy}>{busy ? "Saving..." : "Save entitlement"}</button>
        </div>
      </div>
    </Modal>
  );
}
