"use client";
import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Table, X, Copy, Trash2, User, MapPin, AlertTriangle } from "lucide-react";
import { saveTimetableSlot, clearTimetableSlot, copyStreamTimetable } from "@/app/actions/scheduling";

type Slot = { id: string; streamId: string; dayOfWeek: number; periodId: string; subjectId: string; staffId: string | null; room: string | null };
type Data = {
  terms: { id: string; name: string; label: string; isActiveTerm: boolean }[];
  selectedTermId: string | null;
  periods: { id: string; name: string; startTime: string; endTime: string; type: string }[];
  streams: { id: string; name: string }[];
  subjects: { id: string; name: string; code: string }[];
  staff: { id: string; name: string }[];
  slots: Slot[];
  allocations: { streamId: string; subjectId: string; staffId: string }[];
};

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const COLORS = ["bg-blue-50 border-blue-200 text-blue-800", "bg-emerald-50 border-emerald-200 text-emerald-800", "bg-violet-50 border-violet-200 text-violet-800", "bg-amber-50 border-amber-200 text-amber-800", "bg-sky-50 border-sky-200 text-sky-800", "bg-pink-50 border-pink-200 text-pink-800", "bg-teal-50 border-teal-200 text-teal-800", "bg-orange-50 border-orange-200 text-orange-800"];

export default function TimetableEditor({ data, initialStreamId }: { data: Data; initialStreamId: string | null }) {
  const router = useRouter();
  const [slots, setSlots] = useState<Slot[]>(data.slots);
  // Take the server's copy after each refresh (real ids for copied lessons, others' edits).
  useEffect(() => setSlots(data.slots), [data.slots]);
  const [streamId, setStreamId] = useState(
    initialStreamId && data.streams.some((s) => s.id === initialStreamId) ? initialStreamId : data.streams[0]?.id || ""
  );
  const [cell, setCell] = useState<{ day: number; periodId: string } | null>(null);
  const [form, setForm] = useState({ subjectId: "", staffId: "", room: "" });
  const [copyTo, setCopyTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const termId = data.selectedTermId;
  const subjectById = useMemo(() => new Map(data.subjects.map((s, i) => [s.id, { ...s, color: COLORS[i % COLORS.length] }])), [data.subjects]);
  const staffById = useMemo(() => new Map(data.staff.map((s) => [s.id, s.name])), [data.staff]);
  const streamName = (id: string) => data.streams.find((s) => s.id === id)?.name || "";
  const lessonPeriods = data.periods.filter((p) => p.type === "LESSON");
  const streamSlots = slots.filter((s) => s.streamId === streamId);
  const at = (day: number, periodId: string) => streamSlots.find((s) => s.dayOfWeek === day && s.periodId === periodId);

  // Who else is booked at this day/period, so the teacher picker can flag clashes before saving.
  const busyStaff = (day: number, periodId: string) =>
    new Map(slots.filter((s) => s.dayOfWeek === day && s.periodId === periodId && s.streamId !== streamId && s.staffId).map((s) => [s.staffId!, streamName(s.streamId)]));

  const openCell = (day: number, periodId: string) => {
    const existing = at(day, periodId);
    setForm({ subjectId: existing?.subjectId || "", staffId: existing?.staffId || "", room: existing?.room || "" });
    setFormError(null);
    setCell({ day, periodId });
  };

  const onSubjectChange = (subjectId: string) => {
    // Suggest the teacher allocated to this subject for this stream.
    const alloc = data.allocations.find((a) => a.streamId === streamId && a.subjectId === subjectId);
    setForm((f) => ({ ...f, subjectId, staffId: f.staffId || alloc?.staffId || "" }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cell || !termId) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await saveTimetableSlot({ academicTermId: termId, streamId, dayOfWeek: cell.day, periodId: cell.periodId, subjectId: form.subjectId, staffId: form.staffId || null, room: form.room });
      if (!res.success) return setFormError(res.error || "Could not save the lesson.");
      const next: Slot = { id: res.id!, streamId, dayOfWeek: cell.day, periodId: cell.periodId, subjectId: form.subjectId, staffId: form.staffId || null, room: form.room.trim() || null };
      setSlots((prev) => [...prev.filter((s) => !(s.streamId === streamId && s.dayOfWeek === cell.day && s.periodId === cell.periodId)), next]);
      setError(null);
      setNotice(`${subjectById.get(form.subjectId)?.name} saved for ${DAYS[cell.day - 1]}, ${data.periods.find((p) => p.id === cell.periodId)?.name}.`);
      setCell(null);
      router.refresh();
    } catch (err) {
      console.error(err);
      setFormError("Could not save the lesson. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    const existing = cell && at(cell.day, cell.periodId);
    if (!existing) return;
    setBusy(true);
    try {
      const res = await clearTimetableSlot(existing.id);
      if (!res.success) return setFormError(res.error || "Could not clear the lesson.");
      setSlots((prev) => prev.filter((s) => s.id !== existing.id));
      setNotice("Lesson cleared.");
      setCell(null);
      router.refresh();
    } catch (err) {
      console.error(err);
      setFormError("Could not clear the lesson. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!termId || !copyTo) return;
    if (!confirm(`Replace all lessons in ${streamName(copyTo)} with a copy of ${streamName(streamId)}? Teachers and rooms are not copied.`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await copyStreamTimetable(termId, streamId, copyTo);
      if (!res.success) return setError(res.error || "Could not copy the timetable.");
      const copied = streamSlots.map((s, i) => ({ ...s, id: `copied-${i}-${Date.now()}`, streamId: copyTo, staffId: null, room: null }));
      setSlots((prev) => [...prev.filter((s) => s.streamId !== copyTo), ...copied]);
      setError(null);
      setNotice(`${res.count} lessons copied to ${streamName(copyTo)}. Assign teachers there next.`);
      setCopyTo("");
      router.refresh();
    } catch (err) {
      console.error(err);
      setError("Could not copy the timetable. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const changeTerm = (id: string) => router.push(`/dashboard/academics/scheduling/timetables?termId=${id}&streamId=${streamId}`);

  const filled = streamSlots.length;
  const totalCells = lessonPeriods.length * DAYS.length;
  const unassigned = streamSlots.filter((s) => !s.staffId).length;
  const cellBusy = cell ? busyStaff(cell.day, cell.periodId) : new Map<string, string>();

  if (!termId) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 text-sm font-bold text-amber-800">
        No academic term exists yet. <Link href="/dashboard/academics/scheduling/calendar" className="underline">Create a term</Link> first.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 px-4 py-3 rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-red-700">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && !error && (
        <div role="status" className="flex items-start justify-between gap-3 px-4 py-3 rounded-2xl border border-emerald-200 bg-emerald-50 text-sm font-bold text-emerald-700">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message"><X className="w-4 h-4" /></button>
        </div>
      )}
      {lessonPeriods.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-sm font-bold text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> No teaching periods are set up. <Link href="/dashboard/academics/scheduling/periods" className="underline">Set up periods &amp; bells</Link> first.
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Lessons Scheduled", value: `${filled} / ${totalCells}` },
          { label: "Without a Teacher", value: unassigned },
          { label: "Streams Timetabled", value: new Set(slots.map((s) => s.streamId)).size },
          { label: "Teaching Periods / Day", value: lessonPeriods.length },
        ].map((c) => (
          <div key={c.label} className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl p-4 shadow-sm">
            <p className="text-2xl font-black text-slate-800">{c.value}</p>
            <p className="text-xs font-bold text-slate-500">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Term" value={termId} onChange={(e) => changeTerm(e.target.value)} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              {data.terms.map((t) => <option key={t.id} value={t.id}>{t.label}{t.isActiveTerm ? " (active)" : ""}</option>)}
            </select>
            <select aria-label="Class stream" value={streamId} onChange={(e) => setStreamId(e.target.value)} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              {data.streams.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Copy to stream" value={copyTo} onChange={(e) => setCopyTo(e.target.value)} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="">Copy this timetable to...</option>
              {data.streams.filter((s) => s.id !== streamId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button type="button" onClick={copy} disabled={!copyTo || busy || filled === 0} className="flex items-center gap-2 px-3 py-2 text-sm font-bold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-40">
              <Copy className="w-4 h-4" /> Copy
            </button>
            <Link href="/dashboard/timetable" className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md">
              <Table className="w-4 h-4" /> View &amp; Print
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto p-4">
          <table className="w-full min-w-[760px] border-separate border-spacing-1 text-sm">
            <thead>
              <tr>
                <th className="w-32 text-left text-[11px] font-black uppercase tracking-wider text-slate-400 px-2">Period</th>
                {DAYS.map((d) => <th key={d} className="text-[11px] font-black uppercase tracking-wider text-slate-500 px-2 py-1">{d}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.periods.map((p) => (
                <tr key={p.id}>
                  <td className="px-2 py-1 align-top">
                    <p className="font-black text-slate-700 text-xs">{p.name}</p>
                    <p className="text-[10px] font-bold text-slate-400">{p.startTime}–{p.endTime}</p>
                  </td>
                  {p.type !== "LESSON" ? (
                    <td colSpan={DAYS.length} className="text-center text-[11px] font-black uppercase tracking-widest text-slate-400 bg-slate-50 rounded-xl">{p.name}</td>
                  ) : (
                    DAYS.map((d, i) => {
                      const s = at(i + 1, p.id);
                      const subj = s ? subjectById.get(s.subjectId) : null;
                      return (
                        <td key={d} className="p-0 align-top">
                          <button
                            type="button"
                            onClick={() => openCell(i + 1, p.id)}
                            aria-label={`${d} ${p.name}: ${subj ? subj.name : "empty"}`}
                            className={`w-full min-h-[64px] text-left rounded-xl border px-2.5 py-2 transition-all hover:shadow-md ${subj ? subj.color : "bg-white/50 border-dashed border-slate-200 text-slate-300 hover:border-primary-300 hover:text-primary-500"}`}
                          >
                            {subj ? (
                              <>
                                <p className="font-black text-xs leading-tight">{subj.name}</p>
                                <p className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${s!.staffId ? "opacity-80" : "text-rose-600"}`}><User className="w-3 h-3" />{s!.staffId ? staffById.get(s!.staffId) || "Teacher" : "No teacher"}</p>
                                {s!.room && <p className="text-[10px] font-bold opacity-70 flex items-center gap-1"><MapPin className="w-3 h-3" />{s!.room}</p>}
                              </>
                            ) : (
                              <span className="text-xs font-black">+ Add</span>
                            )}
                          </button>
                        </td>
                      );
                    })
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {cell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="slot-title">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 id="slot-title" className="text-lg font-black text-slate-800">{streamName(streamId)}</h2>
                <p className="text-xs font-bold text-slate-500">{DAYS[cell.day - 1]} · {data.periods.find((p) => p.id === cell.periodId)?.name}</p>
              </div>
              <button onClick={() => setCell(null)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="p-6 space-y-4">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div>
                <label htmlFor="slot-subject" className="block text-sm font-bold text-slate-700 mb-1.5">Subject</label>
                <select id="slot-subject" required value={form.subjectId} onChange={(e) => onSubjectChange(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold">
                  <option value="">Select subject...</option>
                  {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="slot-teacher" className="block text-sm font-bold text-slate-700 mb-1.5">Teacher</label>
                <select id="slot-teacher" value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold">
                  <option value="">No teacher yet</option>
                  {data.staff.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}{cellBusy.has(s.id) ? ` (busy: ${cellBusy.get(s.id)})` : ""}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="slot-room" className="block text-sm font-bold text-slate-700 mb-1.5">Room <span className="font-medium text-slate-400">(optional)</span></label>
                <input id="slot-room" type="text" maxLength={40} value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} placeholder="e.g. Lab 1" className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold" />
              </div>
              <div className="pt-4 flex items-center justify-between gap-3">
                {at(cell.day, cell.periodId) ? (
                  <button type="button" onClick={clear} disabled={busy} className="flex items-center gap-1.5 px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50 rounded-xl disabled:opacity-50">
                    <Trash2 className="w-4 h-4" /> Clear lesson
                  </button>
                ) : <span />}
                <div className="flex gap-3">
                  <button type="button" onClick={() => setCell(null)} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                  <button type="submit" disabled={busy} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-sm disabled:opacity-50">{busy ? "Saving..." : "Save Lesson"}</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
