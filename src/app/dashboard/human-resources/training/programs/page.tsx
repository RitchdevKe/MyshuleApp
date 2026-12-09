"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { GraduationCap, BookOpen, Users, Plus, Search, Pencil, Trash2, CalendarDays, User } from "lucide-react";
import { getProgramsData, createProgram, updateProgram, deleteProgram, type ProgramInput } from "@/app/actions/hr/training";
import { PROGRAM_STATUSES, fmtDay, todayString, notifyChanged } from "../_lib/shared";
import { Modal, Banner, Stat, Badge, inputCls, labelCls, btnPrimary, btnGhost, card } from "../_lib/ui";

type Data = Awaited<ReturnType<typeof getProgramsData>>;
type Program = Data["programs"][number];
const FILTERS = ["All", ...PROGRAM_STATUSES] as const;

function ProgramsContent() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<{ edit?: Program } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getProgramsData());
      setLoadErr(null);
    } catch (e) {
      console.error(e);
      setLoadErr("Could not load training programmes.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const open = () => setForm({});
    window.addEventListener("open_new_program_modal", open);
    if (searchParams.get("add") === "true") open();
    return () => window.removeEventListener("open_new_program_modal", open);
  }, [searchParams]);

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.programs.filter(
      (p) => (filter === "All" || p.status === filter) && (!s || `${p.title} ${p.instructorName} ${p.description}`.toLowerCase().includes(s)),
    );
  }, [data, q, filter]);

  const stats = useMemo(() => {
    const ps = data?.programs ?? [];
    const open = ps.filter((p) => p.status !== "Cancelled" && p.status !== "Draft");
    const completed = ps.filter((p) => p.status === "Completed").length;
    return {
      active: ps.filter((p) => p.status === "Active").length,
      enrolled: ps.filter((p) => p.status !== "Cancelled").reduce((n, p) => n + p.enrolled, 0),
      completion: open.length ? Math.round((completed / open.length) * 100) : 0,
    };
  }, [data]);

  const onDelete = async (p: Program) => {
    if (!confirm(`Delete the programme "${p.title}"? This cannot be undone.`)) return;
    setBusyId(p.id);
    const r = await deleteProgram(p.id);
    setBusyId(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setData((d) => (d ? { ...d, programs: d.programs.filter((x) => x.id !== p.id) } : d));
    setMsg({ ok: true, text: `Programme "${p.title}" deleted.` });
    notifyChanged();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Stat label="Active Programmes" value={data ? stats.active : "..."} icon={GraduationCap} cls="bg-primary-50 text-primary-600" />
        <Stat label="Staff Enrolled" value={data ? stats.enrolled : "..."} icon={Users} cls="bg-emerald-50 text-emerald-600" />
        <Stat label="Completion Rate" value={data ? `${stats.completion}%` : "..."} icon={BookOpen} cls="bg-blue-50 text-blue-600" />
      </div>

      <Banner msg={msg} onClose={() => setMsg(null)} />
      {loadErr && <Banner msg={{ ok: false, text: loadErr }} />}

      <div className="flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="flex items-center gap-2 w-full md:w-auto relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search training programmes..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full md:w-80 pl-9 pr-4 py-2.5 bg-white border border-slate-200/60 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-900 shadow-sm"
          />
        </div>
        <div className="flex gap-2">
          <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value as (typeof FILTERS)[number])} className={`${inputCls} bg-white font-bold`}>
            {FILTERS.map((f) => <option key={f} value={f}>{f === "All" ? "All statuses" : f}</option>)}
          </select>
          <button onClick={() => setForm({})} className={btnPrimary}>
            <Plus className="w-4 h-4" /> New Programme
          </button>
        </div>
      </div>

      {!data && !loadErr ? (
        <p className="text-sm text-slate-500">Loading programmes...</p>
      ) : rows.length === 0 ? (
        <div className={`${card} p-10 text-center text-sm text-slate-500`}>
          {data?.programs.length ? "No programmes match your search or filter." : "No training programmes yet. Click New Programme to add the first one."}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {rows.map((p) => (
            <div key={p.id} className={`${card} p-6 flex flex-col group`} data-program-id={p.id}>
              <div className="flex justify-between items-start mb-3 gap-2">
                <h3 className="text-lg font-black text-slate-800 leading-tight">{p.title}</h3>
                <Badge s={p.status} />
              </div>
              {p.description && <p className="text-sm text-slate-500 mb-3 line-clamp-3">{p.description}</p>}
              <div className="space-y-1.5 text-sm text-slate-600 mb-4">
                <p className="flex items-center gap-2"><CalendarDays className="w-4 h-4 text-slate-400" />{fmtDay(p.startDate)} - {fmtDay(p.endDate)}</p>
                <p className="flex items-center gap-2"><User className="w-4 h-4 text-slate-400" />{p.instructorName || "No instructor assigned"}</p>
                <p className="flex items-center gap-2"><Users className="w-4 h-4 text-slate-400" />{p.enrolled} enrolled</p>
              </div>
              <div className="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-400">{p.addedBy ? `Added by ${p.addedBy}` : ""}</span>
                <div className="flex gap-1">
                  <button onClick={() => setForm({ edit: p })} className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg" title="Edit programme" aria-label={`Edit ${p.title}`}>
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => onDelete(p)} disabled={busyId === p.id} className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-50" title="Delete programme" aria-label={`Delete ${p.title}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {form && data && (
        <ProgramForm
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

function ProgramForm({
  edit,
  staff,
  onClose,
  onSaved,
}: {
  edit?: Program;
  staff: Data["staff"];
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
}) {
  const [f, setF] = useState<ProgramInput>(
    edit
      ? { title: edit.title, description: edit.description, status: edit.status, startDate: edit.startDate, endDate: edit.endDate, instructorId: edit.instructorId }
      : { title: "", description: "", status: "Upcoming", startDate: todayString(), endDate: todayString(), instructorId: "" },
  );
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof ProgramInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.title.trim().length < 3) return setErr("Programme title must be at least 3 characters.");
    if (!f.startDate || !f.endDate) return setErr("Enter the start and end dates.");
    if (f.endDate < f.startDate) return setErr("End date cannot be before the start date.");
    setBusy(true);
    setErr(null);
    const r = edit ? await updateProgram(edit.id, f) : await createProgram(f);
    if (!r.ok) {
      setBusy(false);
      return setErr(r.error);
    }
    await onSaved(edit ? `Programme "${f.title.trim()}" updated.` : `Programme "${f.title.trim()}" created.`);
  };

  return (
    <Modal title={edit ? "Edit Programme" : "New Training Programme"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className={labelCls} htmlFor="pg-title">Title</label>
          <input id="pg-title" className={inputCls} value={f.title} onChange={set("title")} maxLength={150} placeholder="e.g. CBC Assessment Workshop" />
        </div>
        <div>
          <label className={labelCls} htmlFor="pg-desc">Description</label>
          <textarea id="pg-desc" className={inputCls} rows={3} value={f.description} onChange={set("description")} maxLength={2000} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls} htmlFor="pg-start">Start date</label>
            <input id="pg-start" type="date" className={inputCls} value={f.startDate} onChange={set("startDate")} />
          </div>
          <div>
            <label className={labelCls} htmlFor="pg-end">End date</label>
            <input id="pg-end" type="date" className={inputCls} value={f.endDate} min={f.startDate} onChange={set("endDate")} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls} htmlFor="pg-instructor">Instructor (staff)</label>
            <select id="pg-instructor" className={inputCls} value={f.instructorId} onChange={set("instructorId")}>
              <option value="">None / external facilitator</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name} - {s.jobTitle}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="pg-status">Status</label>
            <select id="pg-status" className={inputCls} value={f.status} onChange={set("status")}>
              {PROGRAM_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <p className="text-xs text-slate-500">Staff join a programme through Training Requests; approved requests count as enrolments.</p>
        {err && <p role="alert" className="text-sm font-bold text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnGhost} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Saving..." : edit ? "Save Changes" : "Create Programme"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function ProgramsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading programmes...</p>}>
      <ProgramsContent />
    </Suspense>
  );
}
