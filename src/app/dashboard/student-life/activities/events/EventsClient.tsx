"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Map, Calendar, MapPin, Search, Plus, Users, Edit, Trash2, X, Clock, CheckCircle2, AlertCircle } from "lucide-react";
import { createActivityEvent, updateActivityEvent, deleteActivityEvent } from "@/app/actions/student-life/activities";

type EventItem = {
  id: string;
  title: string;
  type: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  audience: string;
  description: string | null;
  status: string;
  addedBy: string | null;
};

const TYPES = [
  { value: "Sports", label: "Sports fixture / tournament" },
  { value: "Cultural", label: "Cultural / club event" },
  { value: "Other", label: "Trip / other" },
];
const STATUS_STYLE: Record<string, string> = {
  SCHEDULED: "bg-indigo-100 text-indigo-700",
  COMPLETED: "bg-emerald-100 text-emerald-700",
  CANCELLED: "bg-slate-200 text-slate-600",
};
const blank = { title: "", type: "Sports", date: "", startTime: "", endTime: "", location: "", audience: "", description: "", status: "SCHEDULED" };
const inputCls =
  "w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500";

const ymd = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function EventsClient({ initialEvents }: { initialEvents: EventItem[] }) {
  const router = useRouter();
  const [events, setEvents] = useState<EventItem[]>(initialEvents);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<"upcoming" | "all">("upcoming");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const today = ymd(new Date().toISOString());
  const upcoming = events.filter((e) => ymd(e.date) >= today && e.status === "SCHEDULED");
  const shown = (show === "upcoming" ? upcoming : events).filter((e) =>
    [e.title, e.location || "", e.audience].some((f) => f.toLowerCase().includes(search.toLowerCase())),
  );

  const flash = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    window.setTimeout(() => setNotice(null), 5000);
  };

  const openForm = (e?: EventItem) => {
    setEditing(e || null);
    setForm(
      e
        ? {
            title: e.title,
            type: e.type,
            date: ymd(e.date),
            startTime: e.startTime || "",
            endTime: e.endTime || "",
            location: e.location || "",
            audience: e.audience === "Whole School" ? "" : e.audience,
            description: e.description || "",
            status: e.status,
          }
        : blank,
    );
    setError("");
    setOpen(true);
  };

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form.title.trim()) return setError("Enter the event title.");
    if (!form.date) return setError("Choose the event date.");
    setSaving(true);
    setError("");
    const res = editing ? await updateActivityEvent(editing.id, form) : await createActivityEvent(form);
    setSaving(false);
    if (!res.success) return setError(res.error || "Could not save the event.");
    const row: EventItem = {
      id: editing ? editing.id : res.id!,
      title: form.title.trim(),
      type: form.type,
      date: new Date(`${form.date}T00:00:00`).toISOString(),
      startTime: form.startTime || null,
      endTime: form.endTime || null,
      location: form.location.trim() || null,
      audience: form.audience.trim() || "Whole School",
      description: form.description.trim() || null,
      status: form.status,
      addedBy: editing ? editing.addedBy : "You",
    };
    setEvents((prev) =>
      (editing ? prev.map((x) => (x.id === editing.id ? row : x)) : [...prev, row]).sort((a, b) => a.date.localeCompare(b.date)),
    );
    flash(true, editing ? `"${row.title}" updated.` : `"${row.title}" added to the school calendar.`);
    setOpen(false);
    router.refresh();
    window.dispatchEvent(new Event("activities:changed"));
  };

  const remove = async (e: EventItem) => {
    if (!confirm(`Delete "${e.title}"? It will also be removed from the school calendar.`)) return;
    const res = await deleteActivityEvent(e.id);
    if (!res.success) return flash(false, res.error || "Could not delete the event.");
    setEvents((prev) => prev.filter((x) => x.id !== e.id));
    flash(true, `"${e.title}" deleted.`);
    router.refresh();
    window.dispatchEvent(new Event("activities:changed"));
  };

  return (
    <div className="p-8 space-y-6 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px]">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/60 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 bg-violet-100 text-violet-600 rounded-xl flex items-center justify-center">
            <Map className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-800">Events & Trips</h2>
            <p className="text-xs font-bold text-slate-500">Fixtures, club events and trips. They also appear on the school calendar.</p>
          </div>
        </div>
        <button onClick={() => openForm()} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-violet-600 rounded-xl hover:bg-violet-700 shadow-sm">
          <Plus className="w-4 h-4" /> New Event
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold border ${
            notice.ok ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"
          }`}
        >
          {notice.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />} {notice.text}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "All events", value: events.length },
          { label: "Upcoming", value: upcoming.length },
          { label: "Completed", value: events.filter((e) => e.status === "COMPLETED").length },
          { label: "Cancelled", value: events.filter((e) => e.status === "CANCELLED").length },
        ].map((c) => (
          <div key={c.label} className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex flex-col items-center">
            <span className="text-2xl font-black text-slate-800">{c.value}</span>
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{c.label}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col md:flex-row gap-3 bg-white/40 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search events, locations or groups..."
            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex bg-white border border-slate-200 rounded-xl p-1">
          {(["upcoming", "all"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setShow(v)}
              className={`px-3 py-1 text-xs font-bold rounded-lg ${show === v ? "bg-violet-600 text-white" : "text-slate-600"}`}
            >
              {v === "upcoming" ? "Upcoming" : "All"}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {shown.map((e) => (
          <div key={e.id} data-event={e.title} className="bg-white/80 border border-slate-200/60 rounded-2xl p-5 shadow-sm flex flex-col md:flex-row md:items-center gap-4">
            <div className="w-16 shrink-0 text-center bg-violet-50 border border-violet-100 rounded-xl py-2">
              <div className="text-[10px] font-black uppercase text-violet-500">{new Date(e.date).toLocaleDateString(undefined, { month: "short" })}</div>
              <div className="text-2xl font-black text-violet-700 leading-none">{new Date(e.date).getDate()}</div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-black text-slate-800">{e.title}</h3>
                <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${STATUS_STYLE[e.status] || STATUS_STYLE.SCHEDULED}`}>
                  {e.status.toLowerCase()}
                </span>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-500">
                  {TYPES.find((x) => x.value === e.type)?.label || e.type}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs font-medium text-slate-500">
                <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{new Date(e.date).toLocaleDateString()}</span>
                {e.startTime && <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{e.startTime}{e.endTime ? ` - ${e.endTime}` : ""}</span>}
                {e.location && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{e.location}</span>}
                <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" />{e.audience}</span>
                {e.addedBy && <span>Added by {e.addedBy}</span>}
              </div>
            </div>
            <div className="flex gap-1">
              <button onClick={() => openForm(e)} aria-label={`Edit ${e.title}`} className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"><Edit className="w-4 h-4" /></button>
              <button onClick={() => remove(e)} aria-label={`Delete ${e.title}`} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ))}
        {shown.length === 0 && (
          <div className="py-12 text-center text-slate-500 bg-white/50 rounded-3xl border border-slate-200 border-dashed">
            {events.length === 0
              ? 'No events or trips yet. Use "New Event" to plan a fixture, club event or trip.'
              : show === "upcoming" && !search
                ? 'No upcoming events. Switch to "All" to see past ones.'
                : "No events match your search."}
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="font-black text-lg text-slate-800">{editing ? "Edit Event" : "New Event"}</h3>
              <button onClick={() => setOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} noValidate className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label htmlFor="ev-title" className="block text-sm font-bold text-slate-700 mb-1">Title</label>
                <input id="ev-title" className={inputCls} maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Inter-schools football final" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ev-type" className="block text-sm font-bold text-slate-700 mb-1">Type</label>
                  <select id="ev-type" className={inputCls} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                    {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="ev-status" className="block text-sm font-bold text-slate-700 mb-1">Status</label>
                  <select id="ev-status" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    <option value="SCHEDULED">Scheduled</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="ev-date" className="block text-sm font-bold text-slate-700 mb-1">Date</label>
                  <input id="ev-date" type="date" className={inputCls} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="ev-start" className="block text-sm font-bold text-slate-700 mb-1">Start</label>
                  <input id="ev-start" type="time" className={inputCls} value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="ev-end" className="block text-sm font-bold text-slate-700 mb-1">End</label>
                  <input id="ev-end" type="time" className={inputCls} value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                </div>
              </div>
              <div>
                <label htmlFor="ev-location" className="block text-sm font-bold text-slate-700 mb-1">Location</label>
                <input id="ev-location" className={inputCls} maxLength={120} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="e.g. School field / Nairobi National Museum" />
              </div>
              <div>
                <label htmlFor="ev-audience" className="block text-sm font-bold text-slate-700 mb-1">Who takes part</label>
                <input id="ev-audience" className={inputCls} maxLength={120} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} placeholder="e.g. Football U16 team (blank = Whole School)" />
              </div>
              <div>
                <label htmlFor="ev-desc" className="block text-sm font-bold text-slate-700 mb-1">Notes</label>
                <textarea id="ev-desc" rows={3} className={inputCls} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Transport, cost, consent forms..." />
              </div>
              {error && <p role="alert" className="text-sm font-bold text-red-600 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> {error}</p>}
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setOpen(false)} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 rounded-xl shadow-sm">
                  {saving ? "Saving..." : "Save Event"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
