"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Search, ShieldCheck, Clock, ShieldAlert, Award, Plus, Pencil, Trash2 } from "lucide-react";
import { getCertificationsData, createCertification, updateCertification, deleteCertification, type CertInput } from "@/app/actions/hr/training";
import { fmtDay, todayString, notifyChanged, EXPIRING_SOON_DAYS } from "../_lib/shared";
import { Modal, Banner, Stat, Badge, inputCls, labelCls, btnPrimary, btnGhost, card } from "../_lib/ui";

type Data = Awaited<ReturnType<typeof getCertificationsData>>;
type Cert = Data["certifications"][number];
const FILTERS = ["All", "Active", "Expiring soon", "Expired", "Revoked"] as const;

export default function CertificationsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<{ edit?: Cert } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getCertificationsData());
      setLoadErr(null);
    } catch (e) {
      console.error(e);
      setLoadErr("Could not load certifications.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    data?.certifications.forEach((x) => (c[x.state] = (c[x.state] ?? 0) + 1));
    return c;
  }, [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.certifications.filter(
      (c) => (filter === "All" || c.state === filter) && (!s || `${c.staffName} ${c.employeeNumber} ${c.name} ${c.issuer}`.toLowerCase().includes(s)),
    );
  }, [data, q, filter]);

  const onDelete = async (c: Cert) => {
    if (!confirm(`Delete ${c.staffName}'s "${c.name}" certification? This cannot be undone.`)) return;
    setBusyId(c.id);
    const r = await deleteCertification(c.id);
    setBusyId(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setData((d) => (d ? { ...d, certifications: d.certifications.filter((x) => x.id !== c.id) } : d));
    setMsg({ ok: true, text: "Certification deleted." });
    notifyChanged();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Stat label="Valid" value={data ? counts["Active"] ?? 0 : "..."} icon={ShieldCheck} cls="bg-emerald-50 text-emerald-600" />
        <Stat label={`Expiring in ${EXPIRING_SOON_DAYS} days`} value={data ? counts["Expiring soon"] ?? 0 : "..."} icon={Clock} cls="bg-amber-50 text-amber-600" />
        <Stat label="Expired" value={data ? counts["Expired"] ?? 0 : "..."} icon={ShieldAlert} cls="bg-rose-50 text-rose-600" />
      </div>

      <Banner msg={msg} onClose={() => setMsg(null)} />
      {loadErr && <Banner msg={{ ok: false, text: loadErr }} />}

      <div className={`${card} overflow-hidden`}>
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by employee or certification..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <div className="flex gap-2">
            <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value as (typeof FILTERS)[number])} className={`${inputCls} bg-white font-bold`}>
              {FILTERS.map((f) => <option key={f} value={f}>{f === "All" ? "All statuses" : f}</option>)}
            </select>
            <button onClick={() => setForm({})} className={`${btnPrimary} whitespace-nowrap`} disabled={!data}>
              <Plus className="w-4 h-4" /> Add Certification
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-5">Employee</th>
                <th className="py-3 px-5">Certification</th>
                <th className="py-3 px-5">Issued</th>
                <th className="py-3 px-5">Expires</th>
                <th className="py-3 px-5">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {!data && !loadErr ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">Loading certifications...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">{data?.certifications.length ? "No certifications match your search or filter." : "No staff certifications recorded yet."}</td></tr>
              ) : (
                rows.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/50" data-cert-id={c.id}>
                    <td className="py-3 px-5">
                      <p className="font-bold text-slate-800">{c.staffName}</p>
                      <p className="text-xs text-slate-500">{c.employeeNumber} - {c.jobTitle}</p>
                    </td>
                    <td className="py-3 px-5">
                      <p className="font-bold text-slate-800 flex items-center gap-2"><Award className="w-4 h-4 text-slate-400" />{c.name}</p>
                      <p className="text-xs text-slate-500">{c.issuer}{c.addedBy ? ` - added by ${c.addedBy}` : ""}</p>
                    </td>
                    <td className="py-3 px-5 text-slate-600">{fmtDay(c.issueDate)}</td>
                    <td className={`py-3 px-5 font-bold ${c.state === "Expired" ? "text-rose-600" : c.state === "Expiring soon" ? "text-amber-600" : "text-slate-700"}`}>
                      {c.expiryDate ? fmtDay(c.expiryDate) : "No expiry"}
                    </td>
                    <td className="py-3 px-5"><Badge s={c.state} /></td>
                    <td className="py-3 px-5">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => setForm({ edit: c })} className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg" title="Edit certification" aria-label="Edit"><Pencil className="w-4 h-4" /></button>
                        <button onClick={() => onDelete(c)} disabled={busyId === c.id} className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-50" title="Delete certification" aria-label="Delete"><Trash2 className="w-4 h-4" /></button>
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
        <CertForm
          edit={form.edit}
          staff={data.staff}
          onClose={() => setForm(null)}
          onSaved={async (text) => {
            setForm(null);
            setMsg({ ok: true, text });
            notifyChanged();
            await load();
          }}
        />
      )}
    </div>
  );
}

function CertForm({
  edit,
  staff,
  onClose,
  onSaved,
}: {
  edit?: Cert;
  staff: Data["staff"];
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
}) {
  const [f, setF] = useState<CertInput>({
    staffId: edit?.staffId ?? "",
    name: edit?.name ?? "",
    issuer: edit?.issuer ?? "",
    issueDate: edit?.issueDate ?? todayString(),
    expiryDate: edit?.expiryDate ?? "",
    revoked: edit?.status === "Revoked",
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof CertInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  // An inactive staff member keeps their certificate; show them in the list when editing.
  const options = edit && !staff.some((s) => s.id === edit.staffId) ? [{ id: edit.staffId, name: edit.staffName, jobTitle: edit.jobTitle }, ...staff] : staff;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.staffId) return setErr("Choose the staff member.");
    if (f.name.trim().length < 2) return setErr("Enter the certification name.");
    if (f.issuer.trim().length < 2) return setErr("Enter the issuing body.");
    if (!f.issueDate) return setErr("Enter the issue date.");
    if (f.issueDate > todayString()) return setErr("Issue date cannot be in the future.");
    if (f.expiryDate && f.expiryDate < f.issueDate) return setErr("Expiry date cannot be before the issue date.");
    setBusy(true);
    setErr(null);
    const r = edit ? await updateCertification(edit.id, f) : await createCertification(f);
    if (!r.ok) {
      setBusy(false);
      return setErr(r.error);
    }
    await onSaved(edit ? "Certification updated." : "Certification added.");
  };

  return (
    <Modal title={edit ? "Edit Certification" : "Add Certification"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className={labelCls} htmlFor="ct-staff">Staff member</label>
          <select id="ct-staff" className={inputCls} value={f.staffId} onChange={set("staffId")}>
            <option value="">Select staff member...</option>
            {options.map((s) => <option key={s.id} value={s.id}>{s.name} - {s.jobTitle}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls} htmlFor="ct-name">Certification</label>
            <input id="ct-name" className={inputCls} value={f.name} onChange={set("name")} maxLength={150} placeholder="e.g. First Aid" />
          </div>
          <div>
            <label className={labelCls} htmlFor="ct-issuer">Issued by</label>
            <input id="ct-issuer" className={inputCls} value={f.issuer} onChange={set("issuer")} maxLength={150} placeholder="e.g. Kenya Red Cross" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls} htmlFor="ct-issue">Issue date</label>
            <input id="ct-issue" type="date" className={inputCls} value={f.issueDate} max={todayString()} onChange={set("issueDate")} />
          </div>
          <div>
            <label className={labelCls} htmlFor="ct-expiry">Expiry date (blank = no expiry)</label>
            <input id="ct-expiry" type="date" className={inputCls} value={f.expiryDate} min={f.issueDate} onChange={set("expiryDate")} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
          <input type="checkbox" checked={!!f.revoked} onChange={(e) => setF({ ...f, revoked: e.target.checked })} /> Revoked
        </label>
        {err && <p role="alert" className="text-sm font-bold text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnGhost} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Saving..." : edit ? "Save Changes" : "Add Certification"}</button>
        </div>
      </form>
    </Modal>
  );
}
