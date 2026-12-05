"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2, Search, Save, Loader2, Sunrise, Wallet, AlertTriangle, CalendarDays, Users, ChevronDown, ChevronUp,
} from "lucide-react";
import type { AttendanceStatus } from "@prisma/client";
import { saveRollCall, getClassBalances, type RollCallStudent } from "./actions";
import type { StudentFeeStatus } from "@/lib/feeStatus";

type Data = {
  date: string; today: string; isWeekend: boolean;
  streams: { id: string; label: string; mine: boolean }[];
  streamId: string; streamLabel: string; classTeacher: string;
  termName: string; hasTerm: boolean; taken: boolean; takenBy: string;
  students: RollCallStudent[];
};

const STATUS_BTNS: { value: AttendanceStatus; label: string; on: string }[] = [
  { value: "PRESENT", label: "Present", on: "bg-emerald-600 text-white border-emerald-600" },
  { value: "LATE", label: "Late", on: "bg-amber-500 text-white border-amber-500" },
  { value: "ABSENT", label: "Absent", on: "bg-rose-600 text-white border-rose-600" },
  { value: "EXCUSED", label: "Excused", on: "bg-sky-600 text-white border-sky-600" },
];

const kes = (n: number) => `KES ${Math.round(n).toLocaleString("en-KE")}`;

const FEE_PILL: Record<StudentFeeStatus["status"], { label: string; cls: string }> = {
  CLEARED: { label: "Cleared", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  PARTIAL: { label: "Partly paid", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  UNPAID: { label: "Not paid", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  NOT_BILLED: { label: "Not invoiced", cls: "bg-slate-50 text-slate-500 border-slate-200" },
};

function FeeChips({ fees }: { fees: StudentFeeStatus }) {
  if (!fees.lines.length) return <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg border ${FEE_PILL.NOT_BILLED.cls}`}>Not invoiced</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {fees.lines.map(l => {
        const cleared = l.balance <= 0.5;
        const cls = cleared ? FEE_PILL.CLEARED.cls : l.paid > 0 ? FEE_PILL.PARTIAL.cls : FEE_PILL.UNPAID.cls;
        return (
          <span key={l.type} title={`${l.type}: billed ${kes(l.billed)}, paid ${kes(l.paid)}`} className={`text-[10px] font-black px-2 py-0.5 rounded-lg border ${cls}`}>
            {l.type} {cleared ? "✓" : kes(l.balance)}
          </span>
        );
      })}
    </div>
  );
}

export default function DailyAttendanceClient({ initialData }: { initialData: Data }) {
  const router = useRouter();
  const [view, setView] = useState<"roll" | "balances">("roll");
  const [students, setStudents] = useState(initialData.students);
  const [search, setSearch] = useState("");
  const [owingOnly, setOwingOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const go = (params: { streamId?: string; date?: string }) => {
    if (dirty && !confirm("You have unsaved roll call changes. Leave without saving?")) return;
    const q = new URLSearchParams({ streamId: params.streamId ?? initialData.streamId, date: params.date ?? initialData.date });
    router.push(`/dashboard/student-life/attendance/daily?${q}`);
  };

  const setStatus = (id: string, status: AttendanceStatus) => {
    setStudents(prev => prev.map(s => (s.id === id ? { ...s, status } : s)));
    setDirty(true);
  };
  const setRemarks = (id: string, remarks: string) => {
    setStudents(prev => prev.map(s => (s.id === id ? { ...s, remarks } : s)));
    setDirty(true);
  };
  const markAll = () => {
    setStudents(prev => prev.map(s => ({ ...s, status: "PRESENT" })));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    setError("");
    const res = await saveRollCall({
      streamId: initialData.streamId,
      date: initialData.date,
      records: students.map(s => ({ studentId: s.id, status: s.status, remarks: s.remarks })),
    });
    setSaving(false);
    if (!res.success) { setError(res.error || "Failed to save the roll call."); return; }
    setDirty(false);
    setNotice(res.message || "Roll call saved.");
    setTimeout(() => setNotice(""), 5000);
    router.refresh();
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter(s =>
      (!q || s.name.toLowerCase().includes(q) || s.admissionNumber.toLowerCase().includes(q)) &&
      (!owingOnly || s.fees.balance > 0.5));
  }, [students, search, owingOnly]);

  const counts = useMemo(() => {
    const c = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 } as Record<AttendanceStatus, number>;
    students.forEach(s => c[s.status]++);
    const inSchool = students.filter(s => s.status === "PRESENT" || s.status === "LATE");
    return {
      ...c,
      inSchoolOwing: inSchool.filter(s => s.fees.balance > 0.5).length,
      classBalance: students.reduce((t, s) => t + Math.max(0, s.fees.balance), 0),
    };
  }, [students]);

  const future = initialData.date > initialData.today;

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-white/80 border border-slate-200 rounded-3xl shadow-sm p-4 flex flex-wrap items-end gap-3 justify-between">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="rc-stream" className="block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1">Class / Stream</label>
            <select id="rc-stream" value={initialData.streamId} onChange={e => go({ streamId: e.target.value })}
              className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400">
              {initialData.streams.map(s => <option key={s.id} value={s.id}>{s.label}{s.mine ? " (my class)" : ""}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="rc-date" className="block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1">Date</label>
            <input id="rc-date" type="date" value={initialData.date} max={initialData.today} onChange={e => e.target.value && go({ date: e.target.value })}
              className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400" />
          </div>
          <div className="text-xs font-bold text-slate-500 pb-2">
            {initialData.classTeacher ? <>Class teacher: <span className="text-slate-800">{initialData.classTeacher}</span></> : "No class teacher assigned"}
            {initialData.termName && <> · {initialData.termName}</>}
          </div>
        </div>
        <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl" role="tablist">
          <button role="tab" aria-selected={view === "roll"} onClick={() => setView("roll")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black ${view === "roll" ? "bg-white shadow text-primary-900" : "text-slate-600"}`}>
            <Sunrise className="w-3.5 h-3.5" /> Morning Roll Call
          </button>
          <button role="tab" aria-selected={view === "balances"} onClick={() => setView("balances")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black ${view === "balances" ? "bg-white shadow text-primary-900" : "text-slate-600"}`}>
            <Wallet className="w-3.5 h-3.5" /> Class Performance
          </button>
        </div>
      </div>

      {view === "balances" ? (
        <ClassBalances initialStreamId={initialData.streamId} />
      ) : (
        <>
          {initialData.isWeekend && (
            <div role="status" className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold">
              <CalendarDays className="w-4 h-4" /> This is a weekend. Only take a roll call if the class is in school (for example remedial or a school event).
            </div>
          )}
          {!initialData.hasTerm && (
            <div role="alert" className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">
              No academic term is set up, so roll calls can&apos;t be saved yet. Add one in Settings → Academic.
            </div>
          )}

          {/* Summary */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { label: "Present", value: counts.PRESENT, cls: "text-emerald-700" },
              { label: "Late", value: counts.LATE, cls: "text-amber-600" },
              { label: "Absent", value: counts.ABSENT, cls: "text-rose-600" },
              { label: "In school with fee balance", value: counts.inSchoolOwing, cls: "text-rose-700" },
              { label: "Class fee balance", value: kes(counts.classBalance), cls: "text-primary-900" },
            ].map(c => (
              <div key={c.label} className="bg-white/80 border border-slate-200 rounded-2xl p-3 shadow-sm">
                <p className={`text-xl font-black ${c.cls}`}>{c.value}</p>
                <p className="text-[11px] font-bold text-slate-500">{c.label}</p>
              </div>
            ))}
          </div>

          <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or admission no..." aria-label="Search students"
                    className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400 w-60" />
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
                  <input type="checkbox" checked={owingOnly} onChange={e => setOwingOnly(e.target.checked)} className="w-4 h-4 rounded" />
                  Only students with fee balances
                </label>
                <span className="text-xs font-bold text-slate-500">
                  {initialData.taken ? `Taken${initialData.takenBy ? ` by ${initialData.takenBy}` : ""}` : "Not taken yet"}
                  {dirty && " · unsaved changes"}
                </span>
              </div>
              <div className="flex gap-2">
                <button onClick={markAll} disabled={!students.length} className="flex items-center gap-2 px-3 py-2 text-sm font-bold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50">
                  <CheckCircle2 className="w-4 h-4" /> Mark all present
                </button>
                <button onClick={save} disabled={saving || future || !students.length || !initialData.hasTerm}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md disabled:opacity-60">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {initialData.taken ? "Update Roll Call" : "Save Roll Call"}
                </button>
              </div>
            </div>

            {(error || notice) && (
              <div role={error ? "alert" : "status"} className={`mx-5 my-3 px-4 py-2.5 rounded-xl text-sm font-bold border ${error ? "bg-red-50 text-red-700 border-red-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
                {error || notice}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
                    <th className="px-4 py-3 text-[11px] font-black uppercase tracking-wider">Student</th>
                    <th className="px-4 py-3 text-[11px] font-black uppercase tracking-wider">Attendance</th>
                    <th className="px-4 py-3 text-[11px] font-black uppercase tracking-wider">Fees this term</th>
                    <th className="px-4 py-3 text-[11px] font-black uppercase tracking-wider text-right">Balance</th>
                    <th className="px-4 py-3 text-[11px] font-black uppercase tracking-wider">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.length === 0 ? (
                    <tr><td colSpan={5} className="px-5 py-8 text-center text-sm font-bold text-slate-500">No active students are enrolled in {initialData.streamLabel} this year.</td></tr>
                  ) : filtered.length === 0 ? (
                    <tr><td colSpan={5} className="px-5 py-8 text-center text-sm font-bold text-slate-500">No students match.</td></tr>
                  ) : filtered.map(s => (
                    <tr key={s.id} className="hover:bg-primary-50/40">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-800">{s.name}</p>
                        <p className="text-[10px] font-black text-slate-500">{s.admissionNumber}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1" role="radiogroup" aria-label={`Attendance for ${s.name}`}>
                          {STATUS_BTNS.map(b => (
                            <button key={b.value} role="radio" aria-checked={s.status === b.value} aria-label={`${b.label}: ${s.name}`} onClick={() => setStatus(s.id, b.value)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all ${s.status === b.value ? b.on : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"}`}>
                              {b.label}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3"><FeeChips fees={s.fees} /></td>
                      <td className="px-4 py-3 text-right">
                        <span className={`text-xs font-black ${s.fees.balance > 0.5 ? "text-rose-700" : "text-emerald-700"}`}>{s.fees.lines.length ? kes(Math.max(0, s.fees.balance)) : "–"}</span>
                      </td>
                      <td className="px-4 py-3">
                        <input value={s.remarks} onChange={e => setRemarks(s.id, e.target.value)} maxLength={300} placeholder={s.status === "ABSENT" ? "Reason, if known" : ""} aria-label={`Remarks for ${s.name}`}
                          className="w-40 px-2 py-1 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

type Balances = NonNullable<Awaited<ReturnType<typeof getClassBalances>>["data"]>;

function ClassBalances({ initialStreamId }: { initialStreamId: string }) {
  const [data, setData] = useState<Balances | null>(null);
  const [streamId, setStreamId] = useState(initialStreamId);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"balance" | "score" | "name">("balance");

  useEffect(() => {
    let live = true;
    getClassBalances(streamId).then(res => {
      if (!live) return;
      if (!res.success || !res.data) setError(res.error || "Failed to load class balances.");
      else { setError(""); setData(res.data); }
    });
    return () => { live = false; };
  }, [streamId]);

  const sortedStudents = useMemo(() => {
    const list = [...(data?.students || [])];
    if (sortBy === "score") list.sort((a, b) => (b.meanScore ?? -1) - (a.meanScore ?? -1));
    else if (sortBy === "name") list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => b.fees.balance - a.fees.balance);
    return list;
  }, [data, sortBy]);

  if (error) return <div role="alert" className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">{error}</div>;
  if (!data) return <div className="p-8 text-center text-sm font-bold text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-2" />Loading class performance...</div>;

  const selected = data.classes.find(c => c.streamId === data.selectedId);
  const pct = (paid: number, billed: number) => (billed > 0 ? Math.round((paid / billed) * 100) : 0);

  return (
    <div className="space-y-4">
      {selected && (
        <div className="bg-white/80 border border-slate-200 rounded-3xl shadow-sm p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-lg font-black text-slate-800">{selected.label} performance{data.termName ? ` · ${data.termName}` : ""}</h2>
              <p className="text-xs font-bold text-slate-500">{selected.classTeacher ? `Class teacher: ${selected.classTeacher}` : "No class teacher assigned"} · {selected.students} students</p>
            </div>
            <span className="text-2xl font-black text-primary-900">{pct(selected.paid, selected.billed)}% collected</span>
          </div>
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2">Academic</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            {[
              { label: selected.resultsTerm ? `Mean score · ${selected.resultsTerm} exams` : "Mean score", value: selected.meanScore != null ? `${selected.meanScore}%` : "No results yet" },
              { label: "Attendance this term", value: selected.attendancePct != null ? `${selected.attendancePct}%` : "No roll calls yet" },
            ].map(c => (
              <div key={c.label} className="bg-indigo-50/60 rounded-2xl p-3">
                <p className="text-lg font-black text-slate-800">{c.value}</p>
                <p className="text-[11px] font-bold text-slate-500">{c.label}</p>
              </div>
            ))}
          </div>
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2">Fees</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            {[
              { label: "Billed", value: kes(selected.billed) },
              { label: "Paid", value: kes(selected.paid) },
              { label: "Balance", value: kes(Math.max(0, selected.balance)) },
              { label: "Students owing", value: `${selected.owing} of ${selected.students}` },
            ].map(c => (
              <div key={c.label} className="bg-slate-50 rounded-2xl p-3">
                <p className="text-lg font-black text-slate-800">{c.value}</p>
                <p className="text-[11px] font-bold text-slate-500">{c.label}</p>
              </div>
            ))}
          </div>
          {Object.keys(selected.byType).length > 0 && (
            <div className="flex flex-wrap gap-2 mb-4">
              {Object.entries(selected.byType).sort((a, b) => b[1] - a[1]).map(([type, bal]) => (
                <span key={type} className="text-xs font-black px-2.5 py-1 rounded-lg border bg-rose-50 text-rose-700 border-rose-200">{type} owed: {kes(bal)}</span>
              ))}
            </div>
          )}
          <div className="flex justify-end mb-2">
            <label className="text-xs font-bold text-slate-500 flex items-center gap-2">Sort by
              <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)} className="px-2 py-1 text-xs font-bold border border-slate-200 rounded-lg bg-white">
                <option value="balance">Fee balance</option>
                <option value="score">Mean score</option>
                <option value="name">Name</option>
              </select>
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3">Student</th><th className="py-2 pr-3 text-right">Mean</th><th className="py-2 pr-3 text-right">Position</th><th className="py-2 pr-3 text-right">Attendance</th><th className="py-2 pr-3">Fees</th>
                  <th className="py-2 pr-3 text-right">Billed</th><th className="py-2 pr-3 text-right">Paid</th><th className="py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedStudents.map(s => (
                  <tr key={s.id}>
                    <td className="py-2 pr-3"><p className="font-bold text-slate-800">{s.name}</p><p className="text-[10px] font-black text-slate-500">{s.admissionNumber}</p></td>
                    <td className="py-2 pr-3 text-right text-xs font-black text-indigo-700">{s.meanScore != null ? `${s.meanScore}%` : "–"}</td>
                    <td className="py-2 pr-3 text-right text-xs font-bold">{s.rank != null ? `${s.rank} / ${data.students.filter(x => x.meanScore != null).length}` : "–"}</td>
                    <td className="py-2 pr-3 text-right text-xs font-bold">{s.attendancePct != null ? `${s.attendancePct}%` : "–"}</td>
                    <td className="py-2 pr-3"><FeeChips fees={s.fees} /></td>
                    <td className="py-2 pr-3 text-right text-xs font-bold">{kes(s.fees.billed)}</td>
                    <td className="py-2 pr-3 text-right text-xs font-bold">{kes(s.fees.paid)}</td>
                    <td className={`py-2 text-right text-xs font-black ${s.fees.balance > 0.5 ? "text-rose-700" : "text-emerald-700"}`}>{kes(Math.max(0, s.fees.balance))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 bg-white/80 flex items-center gap-2">
          <Users className="w-4 h-4 text-primary-700" />
          <h3 className="text-sm font-black text-slate-800">All classes{data.termName ? ` · ${data.termName}` : ""}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
                {["Class", "Class Teacher", "Students", "Mean Score", "Attendance", "Billed", "Paid", "Balance", "Collected", ""].map(h => (
                  <th key={h} className="px-4 py-3 text-[11px] font-black uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.classes.length === 0 ? (
                <tr><td colSpan={10} className="px-5 py-8 text-center text-sm font-bold text-slate-500">No students are enrolled this year.</td></tr>
              ) : data.classes.map(c => {
                const p = pct(c.paid, c.billed);
                return (
                  <React.Fragment key={c.streamId}>
                    <tr className={`hover:bg-primary-50/40 ${c.streamId === data.selectedId ? "bg-primary-50/60" : ""}`}>
                      <td className="px-4 py-3 font-bold text-slate-800">{c.label}{c.mine && <span className="ml-1 text-[10px] font-black text-secondary-600">MY CLASS</span>}</td>
                      <td className="px-4 py-3 text-xs font-bold text-slate-600">{c.classTeacher || "–"}</td>
                      <td className="px-4 py-3 text-xs font-bold">{c.students}{c.owing > 0 && <span className="text-rose-600"> ({c.owing} owing)</span>}</td>
                      <td className="px-4 py-3 text-xs font-black text-indigo-700" title={c.resultsTerm ? `${c.resultsTerm} exams` : ""}>{c.meanScore != null ? `${c.meanScore}%` : "–"}</td>
                      <td className="px-4 py-3 text-xs font-bold">{c.attendancePct != null ? `${c.attendancePct}%` : "–"}</td>
                      <td className="px-4 py-3 text-xs font-bold">{kes(c.billed)}</td>
                      <td className="px-4 py-3 text-xs font-bold">{kes(c.paid)}</td>
                      <td className={`px-4 py-3 text-xs font-black ${c.balance > 0.5 ? "text-rose-700" : "text-emerald-700"}`}>{kes(Math.max(0, c.balance))}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${p >= 80 ? "bg-emerald-500" : p >= 50 ? "bg-amber-500" : "bg-rose-500"}`} style={{ width: `${p}%` }} /></div>
                          <span className="text-xs font-black">{p}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button onClick={() => setExpanded(expanded === c.streamId ? null : c.streamId)} aria-label={`Fee types owed in ${c.label}`} className="p-1 text-slate-500 hover:text-primary-700">
                          {expanded === c.streamId ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                        <button onClick={() => setStreamId(c.streamId)} className="ml-1 text-xs font-black text-primary-700 hover:underline">View students</button>
                      </td>
                    </tr>
                    {expanded === c.streamId && (
                      <tr><td colSpan={10} className="px-4 pb-3">
                        {Object.keys(c.byType).length ? (
                          <div className="flex flex-wrap gap-2">
                            {Object.entries(c.byType).sort((a, b) => b[1] - a[1]).map(([type, bal]) => (
                              <span key={type} className="text-[11px] font-black px-2 py-0.5 rounded-lg border bg-rose-50 text-rose-700 border-rose-200">{type}: {kes(bal)}</span>
                            ))}
                          </div>
                        ) : <span className="text-xs font-bold text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />Nothing owed</span>}
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-[11px] font-bold text-slate-500 border-t border-slate-100 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" /> Mean score uses the latest term with marked exams for each class. Fee types come from invoice lines. Payments are recorded per invoice, so each payment is shared across that invoice&apos;s lines in proportion to their amounts.
        </p>
      </div>
    </div>
  );
}
