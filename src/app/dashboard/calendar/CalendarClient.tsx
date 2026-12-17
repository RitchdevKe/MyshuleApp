"use client";

import React, { useState, useMemo } from "react";
import { addCalendarEvent, updateCalendarEvent, deleteCalendarEvent, type CalEvent, type CalTerm } from './actions';
import {
  ChevronLeft, ChevronRight, Plus, Clock, MapPin,
  Users, X, CalendarDays, Zap, BookOpen, DollarSign,
  Trophy, Megaphone, GraduationCap, Briefcase, Star,
  Check, AlertCircle
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

type EventCategory = CalEvent["category"];

// ─── Category Config ──────────────────────────────────────────────────────────

const CAT: Record<EventCategory, { label: string; icon: React.ElementType; pill: string; dot: string; border: string; bg: string }> = {
  exam:     { label: "Exam",      icon: BookOpen,      pill: "bg-blue-100 text-blue-700",    dot: "bg-blue-500",    border: "border-blue-300",   bg: "bg-blue-50" },
  fee:      { label: "Finance",   icon: DollarSign,    pill: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500", border: "border-emerald-300", bg: "bg-emerald-50" },
  sports:   { label: "Sports",    icon: Trophy,        pill: "bg-orange-100 text-orange-700", dot: "bg-orange-500",  border: "border-orange-300",  bg: "bg-orange-50" },
  holiday:  { label: "Holiday",   icon: Star,          pill: "bg-pink-100 text-pink-700",    dot: "bg-pink-500",    border: "border-pink-300",    bg: "bg-pink-50" },
  meeting:  { label: "Meeting",   icon: Briefcase,     pill: "bg-violet-100 text-violet-700",dot: "bg-violet-500",  border: "border-violet-300",  bg: "bg-violet-50" },
  academic: { label: "Academic",  icon: GraduationCap, pill: "bg-sky-100 text-sky-700",      dot: "bg-sky-500",     border: "border-sky-300",     bg: "bg-sky-50" },
  other:    { label: "Other",     icon: Megaphone,     pill: "bg-slate-100 text-slate-700",  dot: "bg-slate-400",   border: "border-slate-300",   bg: "bg-slate-50" },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS_SHORT = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const DAYS_FULL  = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

function daysInMonth(year: number, month: number) { return new Date(year, month + 1, 0).getDate(); }
function firstDayOfMonth(year: number, month: number) { return new Date(year, month, 1).getDay(); }
function toDateStr(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
}
function todayStr() {
  const t = new Date();
  return toDateStr(t.getFullYear(), t.getMonth(), t.getDate());
}

// ─── Components ───────────────────────────────────────────────────────────────

function EventPill({ event, compact = false }: { event: CalEvent; compact?: boolean }) {
  const cat = CAT[event.category];
  const Icon = cat.icon;
  return (
    <div className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer hover:-translate-y-0.5 transition-transform ${cat.pill} border ${cat.border} truncate`}>
      {!compact && <Icon className="w-2.5 h-2.5 flex-shrink-0" />}
      <span className="truncate">{event.title}</span>
    </div>
  );
}

interface EventModalProps {
  event: CalEvent;
  onClose: () => void;
  onEdit: () => void;
  onDeleted: (id: string) => void;
}
function EventModal({ event, onClose, onEdit, onDeleted }: EventModalProps) {
  const cat = CAT[event.category];
  const Icon = cat.icon;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    if (!window.confirm(`Delete "${event.title}"? This cannot be undone.`)) return;
    setBusy(true); setError(null);
    const res = await deleteCalendarEvent(event.id);
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    onDeleted(event.id);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" />
      <div
        className="relative bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 z-10"
        onClick={e => e.stopPropagation()}
      >
        <div className={`absolute top-0 left-0 right-0 h-1.5 rounded-t-3xl ${cat.dot}`} />

        <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 transition-colors">
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3 mb-5 mt-2">
          <div className={`w-11 h-11 rounded-2xl ${cat.bg} border ${cat.border} flex items-center justify-center flex-shrink-0`}>
            <Icon className={`w-5 h-5 ${cat.pill.split(" ")[1]}`} />
          </div>
          <div>
            <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${cat.pill}`}>{cat.label}</span>
            <h2 className="text-xl font-black text-slate-800 mt-1 leading-tight">{event.title}</h2>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-2.5 text-sm text-slate-600">
            <CalendarDays className="w-4 h-4 text-slate-400 flex-shrink-0" />
            <span className="font-semibold">{event.date}{event.endDate ? ` to ${event.endDate}` : ""}</span>
          </div>
          {event.location && (
            <div className="flex items-center gap-2.5 text-sm text-slate-600">
              <MapPin className="w-4 h-4 text-slate-400 flex-shrink-0" />
              <span className="font-semibold">{event.location}</span>
            </div>
          )}
          {event.attendees && (
            <div className="flex items-center gap-2.5 text-sm text-slate-600">
              <Users className="w-4 h-4 text-slate-400 flex-shrink-0" />
              <span className="font-semibold">RSVPs: {event.attendees}</span>
            </div>
          )}
          {event.description && (
            <p className="text-sm text-slate-500 bg-slate-50 rounded-2xl p-4 border border-slate-100 font-medium leading-relaxed">
              {event.description}
            </p>
          )}
          {event.addedBy && <p className="text-xs text-slate-400 font-semibold">Added by {event.addedBy}</p>}
          {error && <p className="text-sm text-rose-600 font-semibold">{error}</p>}
        </div>

        <div className="flex gap-2 mt-6">
          {event.editable && (
            <>
              <button onClick={onEdit} disabled={busy} className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-black hover:bg-indigo-700 transition-colors disabled:opacity-50">Edit Event</button>
              <button onClick={handleDelete} disabled={busy} className="flex-1 py-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-sm font-black hover:bg-rose-100 transition-colors disabled:opacity-50">{busy ? "Deleting..." : "Delete"}</button>
            </>
          )}
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-black hover:bg-slate-200 transition-colors">Close</button>
        </div>
      </div>
    </div>
  );
}

interface EventFormModalProps { defaultDate: string; editing?: CalEvent | null; onClose: () => void; onSaved: (e: CalEvent) => void; }
function EventFormModal({ defaultDate, editing, onClose, onSaved }: EventFormModalProps) {
  const [title, setTitle] = useState(editing?.title ?? "");
  const [date, setDate] = useState(editing?.date ?? defaultDate);
  const [location, setLocation] = useState(editing?.location ?? "");
  const [attendees, setAttendees] = useState(editing?.attendees ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "Title is required.";
    if (!location.trim()) errs.location = "Location is required.";
    if (!date) errs.date = "A valid date is required.";
    setFieldErrors(errs); setError(null);
    if (Object.keys(errs).length) return;
    setSaving(true);
    const input = { title, date, location, attendees };
    const res = editing ? await updateCalendarEvent(editing.id, input) : await addCalendarEvent(input);
    setSaving(false);
    if (!res.ok) { setError(res.error); setFieldErrors(res.fieldErrors ?? {}); return; }
    onSaved(res.data);
  }

  const inputCls = "w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition-all placeholder:text-slate-400";
  const errOf = (k: string) => fieldErrors[k] ? <p className="text-xs text-rose-600 font-semibold mt-1">{fieldErrors[k]}</p> : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" />
      <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-lg p-6 z-10 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 transition-colors">
          <X className="w-4 h-4" />
        </button>

        <h2 className="text-xl font-black text-slate-800 mb-1">{editing ? "Edit Event" : "New Calendar Event"}</h2>
        <p className="text-xs text-slate-500 font-medium mb-5">Saved as a school event (also listed in Student Life &gt; Engagement). The category is set from the title, e.g. &quot;Staff Meeting&quot; or &quot;Sports Day&quot;.</p>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label className="text-xs font-black text-slate-500 uppercase tracking-wider block mb-1.5">Event Title *</label>
            <input name="title" value={title} maxLength={120} onChange={e => setTitle(e.target.value)} placeholder="e.g. Parents Meeting" className={inputCls} />
            {errOf("title")}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-slate-500 uppercase tracking-wider block mb-1.5">Date *</label>
              <input name="date" type="date" value={date} onChange={e => setDate(e.target.value)} className={inputCls} />
              {errOf("date")}
            </div>
            <div>
              <label className="text-xs font-black text-slate-500 uppercase tracking-wider block mb-1.5">Location *</label>
              <input name="location" value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Main Hall" className={inputCls} />
              {errOf("location")}
            </div>
          </div>

          <div>
            <label className="text-xs font-black text-slate-500 uppercase tracking-wider block mb-1.5">RSVPs</label>
            <input name="attendees" value={attendees} onChange={e => setAttendees(e.target.value)} placeholder="e.g. 12 or 12/40 (confirmed/invited)" className={inputCls} />
            {errOf("attendees")}
          </div>

          {error && <p className="text-sm text-rose-600 font-semibold flex items-center gap-1.5"><AlertCircle className="w-4 h-4" />{error}</p>}

          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="flex-1 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-black shadow-md shadow-indigo-300/30 hover:shadow-indigo-400/40 transition-all flex items-center justify-center gap-2 disabled:opacity-60">
              <Check className="w-4 h-4" /> {saving ? "Saving..." : "Save Event"}
            </button>
            <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-700 text-sm font-black hover:bg-slate-200 transition-colors">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CalendarClient({ initialEvents, terms }: { initialEvents: CalEvent[]; terms: CalTerm[] }) {
  const today = new Date();
  const todStr = todayStr();
  // focus = the date the current view is anchored on (month shown, week containing it, or the day itself).
  const [focus, setFocus] = useState<string>(todStr);
  const focusDate = new Date(focus + "T12:00:00");
  const year = focusDate.getFullYear();
  const month = focusDate.getMonth();
  const [view, setView]   = useState<"month" | "week" | "day">("month");
  const [selectedDay, setSelectedDay]       = useState<string | null>(null);
  const [viewingEvent, setViewingEvent]     = useState<CalEvent | null>(null);
  const [addingForDate, setAddingForDate]   = useState<string | null>(null);
  const [editingEvent, setEditingEvent]     = useState<CalEvent | null>(null);
  const [filterCat, setFilterCat]           = useState<EventCategory | "all">("all");
  const [events, setEvents]                 = useState<CalEvent[]>(initialEvents);
  const [notice, setNotice]                 = useState<string | null>(null);

  function flash(msg: string) { setNotice(msg); setTimeout(() => setNotice(null), 4000); }

  function shift(delta: number) {
    const d = new Date(focus + "T12:00:00");
    if (view === "month") { d.setDate(1); d.setMonth(d.getMonth() + delta); }
    else d.setDate(d.getDate() + delta * (view === "week" ? 7 : 1));
    const s = toDateStr(d.getFullYear(), d.getMonth(), d.getDate());
    setFocus(s);
    if (view === "day") setSelectedDay(s);
  }

  function goToday() {
    setFocus(todStr);
    setSelectedDay(todStr);
  }

  const filteredEvents = useMemo(() =>
    filterCat === "all" ? events : events.filter(e => e.category === filterCat),
    [events, filterCat]);

  // Multi-day events (e.g. exams) show on every day of their range.
  function eventsOnDate(dateStr: string) {
    return filteredEvents.filter(e => e.endDate ? e.date <= dateStr && dateStr <= e.endDate : e.date === dateStr);
  }

  const todayEvents = filteredEvents.filter(e => e.endDate ? e.date <= todStr && todStr <= e.endDate : e.date === todStr)
    .sort((a, b) => a.title.localeCompare(b.title));

  // Upcoming (next 14 days, excluding today)
  const upcomingEvents = useMemo(() => {
    const s = new Date(); s.setDate(s.getDate() + 1);
    const e = new Date(); e.setDate(e.getDate() + 14);
    const startStr = toDateStr(s.getFullYear(), s.getMonth(), s.getDate());
    const endStr = toDateStr(e.getFullYear(), e.getMonth(), e.getDate());
    return filteredEvents
      .filter(ev => ev.date >= startStr && ev.date <= endStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 5);
  }, [filteredEvents]);

  // Month grid
  const firstDay  = firstDayOfMonth(year, month);
  const totalDays = daysInMonth(year, month);

  // School term(s) overlapping the month shown, from Academics term dates.
  function termLabel() {
    const mStart = toDateStr(year, month, 1);
    const mEnd = toDateStr(year, month, totalDays);
    const hit = terms.filter(t => t.start <= mEnd && t.end >= mStart).map(t => t.name);
    return hit.length ? hit.join(" / ") : "No term / holiday";
  }

  // Stats for the month shown (respecting the category filter)
  const monthEvents = filteredEvents.filter(e => {
    const [y, m] = e.date.split("-").map(Number);
    return y === year && m === month + 1;
  });

  function onSaved(ev: CalEvent) {
    const wasEditing = !!editingEvent;
    setEvents(prev => wasEditing ? prev.map(p => p.id === ev.id ? ev : p) : [...prev, ev]);
    setAddingForDate(null); setEditingEvent(null); setViewingEvent(null);
    setFocus(ev.date);
    flash(wasEditing ? `Updated "${ev.title}".` : `Added "${ev.title}" on ${ev.date}.`);
  }

  function onDeleted(id: string) {
    const ev = events.find(e => e.id === id);
    setEvents(prev => prev.filter(e => e.id !== id));
    setViewingEvent(null);
    flash(`Deleted "${ev?.title ?? "event"}".`);
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-16 pt-2">

      {/* ── Header ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight">School Calendar</h1>
          <p className="text-sm text-slate-500 font-medium mt-0.5">Manage academic events, holidays, and operational schedules.</p>
        </div>
        <button
          onClick={() => setAddingForDate(todStr)}
          className="flex items-center gap-2 px-5 py-2.5 text-sm font-black text-white bg-gradient-to-r from-indigo-600 to-violet-600 rounded-2xl shadow-lg shadow-indigo-300/40 hover:shadow-indigo-400/60 hover:-translate-y-0.5 transition-all"
        >
          <Plus className="w-4 h-4" /> Add Event
        </button>
      </div>

      {/* ── Month Stats ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Events This Month", value: monthEvents.length,                                          icon: CalendarDays,   color: "text-indigo-600 bg-indigo-50" },
          { label: "Exams Scheduled",   value: monthEvents.filter(e=>e.category==="exam").length,           icon: BookOpen,       color: "text-blue-600 bg-blue-50" },
          { label: "Events Today",        value: todayEvents.length,                                          icon: Zap,            color: "text-emerald-600 bg-emerald-50" },
          { label: "Holidays",          value: monthEvents.filter(e=>e.category==="holiday").length,        icon: Star,           color: "text-pink-600 bg-pink-50" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl p-4 flex items-center gap-3 shadow-sm">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}><Icon className="w-5 h-5" /></div>
            <div>
              <p className="text-2xl font-black text-slate-800">{value}</p>
              <p className="text-xs font-bold text-slate-500">{label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Controls ── */}
      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl p-3.5 flex flex-wrap items-center gap-3 shadow-sm">
        {/* View toggle */}
        <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
          {(["month","week","day"] as const).map(v => (
            <button key={v} onClick={() => setView(v)}
              className={`px-4 py-1.5 text-xs font-black rounded-lg capitalize transition-all ${view===v ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
              {v}
            </button>
          ))}
        </div>

        <div className="w-px h-5 bg-slate-200" />

        {/* Category filter */}
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setFilterCat("all")}
            className={`px-3 py-1 rounded-full text-[11px] font-black transition-all ${filterCat==="all" ? "bg-slate-700 text-white shadow" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
            All
          </button>
          {(Object.keys(CAT) as EventCategory[]).map(cat => {
            const c = CAT[cat];
            const Icon = c.icon;
            return (
              <button key={cat} onClick={() => setFilterCat(cat)}
                className={`flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black border transition-all ${filterCat===cat ? `${c.pill} ${c.border} scale-105 shadow-sm` : "bg-slate-100 border-transparent text-slate-600 hover:bg-slate-200"}`}>
                <Icon className="w-3 h-3" />{c.label}
              </button>
            );
          })}
        </div>

        {/* Month navigator */}
        <div className="flex items-center gap-1.5 ml-auto">
          <button onClick={() => shift(-1)} aria-label="Previous" className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors">
            <ChevronLeft className="w-4 h-4 text-slate-600" />
          </button>
          <button onClick={goToday} className="px-3 py-1.5 rounded-xl text-xs font-black text-indigo-600 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors">Today</button>
          <button onClick={() => shift(1)} aria-label="Next" className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors">
            <ChevronRight className="w-4 h-4 text-slate-600" />
          </button>
        </div>
      </div>

      {/* ── Main Content ── */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">

        {/* Calendar Grid */}
        <div className="lg:col-span-3 bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col">

          {/* Month Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100/80 bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-t-3xl">
            <div>
              <h2 className="text-2xl font-black">{MONTHS[month]} <span className="text-indigo-200 font-medium">{year}</span></h2>
            </div>
            <span className="text-xs font-black bg-white/20 px-3 py-1 rounded-full">{termLabel()}</span>
          </div>

          {/* Day headers */}
          <div className="grid grid-cols-7 border-b border-slate-100">
            {DAYS_SHORT.map((d, i) => (
              <div key={d} className={`py-2.5 text-center text-[11px] font-black uppercase tracking-wider ${i===0||i===6 ? "text-rose-400" : "text-slate-500"}`}>{d}</div>
            ))}
          </div>

          {/* Month view */}
          {view === "month" && (
            <div className="grid grid-cols-7 flex-1">
              {/* Leading empty cells */}
              {Array.from({ length: firstDay }).map((_, i) => (
                <div key={`pre-${i}`} className="min-h-[100px] bg-slate-50/60 border-r border-b border-slate-100/80 p-2" />
              ))}

              {/* Day cells */}
              {Array.from({ length: totalDays }, (_, i) => i + 1).map(day => {
                const dateStr = toDateStr(year, month, day);
                const dayEvents = eventsOnDate(dateStr);
                const isToday = dateStr === todStr;
                const isSelected = dateStr === selectedDay;
                const isWeekend = (new Date(year, month, day).getDay() === 0 || new Date(year, month, day).getDay() === 6);

                return (
                  <div
                    key={day}
                    onClick={() => { setSelectedDay(dateStr === selectedDay ? null : dateStr); setFocus(dateStr); }}
                    className={`min-h-[100px] border-r border-b border-slate-100/80 p-2 cursor-pointer transition-all group relative flex flex-col
                      ${isToday ? "bg-indigo-50/60" : isWeekend ? "bg-rose-50/30" : "bg-white hover:bg-slate-50/80"}
                      ${isSelected ? "ring-2 ring-inset ring-indigo-400" : ""}
                    `}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className={`text-sm font-black w-7 h-7 flex items-center justify-center rounded-full transition-all ${
                        isToday
                          ? "bg-indigo-600 text-white shadow-md shadow-indigo-400/40"
                          : isSelected
                            ? "bg-indigo-100 text-indigo-700"
                            : isWeekend
                              ? "text-rose-400"
                              : "text-slate-700 group-hover:text-indigo-600"
                      }`}>{day}</span>

                      <button
                        onClick={e => { e.stopPropagation(); setAddingForDate(dateStr); }}
                        className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-0.5 flex-1">
                      {dayEvents.slice(0, 2).map(ev => (
                        <div key={ev.id} onClick={e => { e.stopPropagation(); setViewingEvent(ev); }}>
                          <EventPill event={ev} />
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <div className="text-[10px] font-black text-slate-400 px-1">+{dayEvents.length - 2} more</div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Trailing empty cells */}
              {(() => {
                const total = firstDay + totalDays;
                const rem = total % 7 === 0 ? 0 : 7 - (total % 7);
                return Array.from({ length: rem }).map((_, i) => (
                  <div key={`post-${i}`} className="min-h-[100px] bg-slate-50/60 border-r border-b border-slate-100/80 p-2" />
                ));
              })()}
            </div>
          )}

          {/* Week view */}
          {view === "week" && (() => {
            const td = new Date(focus + "T12:00:00");
            const dow = td.getDay();
            const weekStart = new Date(td); weekStart.setDate(td.getDate() - dow);
            const weekDays = Array.from({ length: 7 }, (_, i) => {
              const d = new Date(weekStart); d.setDate(weekStart.getDate() + i);
              return { date: d, str: toDateStr(d.getFullYear(), d.getMonth(), d.getDate()) };
            });
            return (
              <div className="flex flex-1">
                {weekDays.map(({ date: wd, str }) => {
                  const dayEvs = eventsOnDate(str);
                  const isToday = str === todStr;
                  const isWknd  = wd.getDay() === 0 || wd.getDay() === 6;
                  return (
                    <div key={str} className={`flex-1 border-r border-slate-100 p-3 min-h-[300px] ${isToday ? "bg-indigo-50/50" : isWknd ? "bg-rose-50/20" : "bg-white"}`}>
                      <div className={`text-center mb-3`}>
                        <p className={`text-[11px] font-black uppercase tracking-wider ${isToday ? "text-indigo-600" : "text-slate-400"}`}>{DAYS_SHORT[wd.getDay()]}</p>
                        <span className={`text-lg font-black w-9 h-9 rounded-full flex items-center justify-center mx-auto mt-1 ${isToday ? "bg-indigo-600 text-white shadow-md" : "text-slate-700"}`}>{wd.getDate()}</span>
                      </div>
                      <div className="space-y-1">
                        {dayEvs.map(ev => (
                          <div key={ev.id} onClick={() => setViewingEvent(ev)}>
                            <EventPill event={ev} compact />
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Day view */}
          {view === "day" && (() => {
            const dayToShow = focus;
            const dayEvs = eventsOnDate(dayToShow).sort((a,b) => a.title.localeCompare(b.title));
            const dateObj = new Date(dayToShow + "T12:00:00");
            return (
              <div className="p-6 min-h-[300px]">
                <div className="flex items-center gap-2 mb-5">
                  <span className="text-2xl font-black text-slate-800">{DAYS_FULL[dateObj.getDay()]}</span>
                  <span className="text-xl font-bold text-slate-400">{dateObj.getDate()} {MONTHS[dateObj.getMonth()]}</span>
                  {dayToShow === todStr && <span className="text-xs font-black bg-indigo-600 text-white px-2.5 py-0.5 rounded-full ml-1">Today</span>}
                </div>
                {dayEvs.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <CalendarDays className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <p className="font-bold">No events on this day</p>
                    <button onClick={() => setAddingForDate(dayToShow)} className="mt-3 text-xs font-black text-indigo-600 hover:underline">+ Add Event</button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {dayEvs.map(ev => {
                      const cat = CAT[ev.category];
                      const Icon = cat.icon;
                      return (
                        <div key={ev.id} onClick={() => setViewingEvent(ev)}
                          className={`flex gap-4 p-4 rounded-2xl border ${cat.border} ${cat.bg} cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all`}>
                          <div className={`w-10 h-10 rounded-xl ${cat.pill} border ${cat.border} flex items-center justify-center flex-shrink-0`}>
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="flex-1">
                            <p className="font-black text-slate-800">{ev.title}</p>
                                                        {ev.location && <p className="text-xs font-bold text-slate-500 mt-0.5 flex items-center gap-1"><MapPin className="w-3 h-3" />{ev.location}</p>}
                          </div>
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full self-start ${cat.pill}`}>{cat.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* ── Right Sidebar ── */}
        <div className="space-y-5">

          {/* Today's Schedule */}
          <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl p-5 shadow-md">
            <h3 className="font-black text-slate-800 flex items-center gap-2 mb-4">
              <div className="w-7 h-7 bg-indigo-50 rounded-lg flex items-center justify-center">
                <Clock className="w-4 h-4 text-indigo-600" />
              </div>
              Today's Schedule
            </h3>
            {todayEvents.length === 0 ? (
              <p className="text-sm text-slate-400 font-medium text-center py-4">No events today</p>
            ) : (
              <div className="space-y-4">
                {todayEvents.map(ev => {
                  const cat = CAT[ev.category];
                  return (
                    <div
                      key={ev.id}
                      onClick={() => setViewingEvent(ev)}
                      className={`relative pl-4 border-l-2 ${cat.border} cursor-pointer group hover:pl-5 transition-all`}
                    >
                      <div className={`absolute -left-[5px] top-1 w-2.5 h-2.5 rounded-full border-2 border-white ${cat.dot}`} />
                      <p className="text-sm font-black text-slate-800 group-hover:text-indigo-700 transition-colors">{ev.title}</p>
                      {ev.location && <p className="text-xs font-bold text-slate-400 mt-0.5 flex items-center gap-1"><MapPin className="w-3 h-3" />{ev.location}</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Upcoming Events */}
          <div className="bg-gradient-to-b from-slate-800 to-slate-900 rounded-3xl shadow-xl shadow-slate-900/30 p-5 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-40 h-40 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-32 h-32 bg-violet-500/20 rounded-full blur-3xl pointer-events-none" />

            <h3 className="font-black text-white flex items-center gap-2 mb-4 relative z-10">
              <div className="w-7 h-7 bg-white/10 rounded-lg flex items-center justify-center">
                <CalendarDays className="w-4 h-4 text-indigo-300" />
              </div>
              Upcoming
            </h3>

            <div className="space-y-2 relative z-10">
              {upcomingEvents.length === 0 ? (
                <p className="text-slate-400 text-sm font-medium text-center py-4">No upcoming events</p>
              ) : upcomingEvents.map(ev => {
                const cat = CAT[ev.category];
                const Icon = cat.icon;
                const evDate = new Date(ev.date + "T12:00:00");
                const diffDays = Math.round((evDate.getTime() - today.getTime()) / 86400000);
                const whenLabel = diffDays === 1 ? "Tomorrow" : diffDays <= 7 ? `In ${diffDays} days` : `${evDate.getDate()} ${MONTHS[evDate.getMonth()].slice(0,3)}`;
                return (
                  <div
                    key={ev.id}
                    onClick={() => setViewingEvent(ev)}
                    className="p-3 bg-white/10 backdrop-blur-md rounded-2xl border border-white/10 hover:bg-white/15 cursor-pointer transition-all group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${cat.pill}`}>{whenLabel}</span>
                      <Icon className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                    <p className="text-sm font-bold text-white group-hover:text-indigo-200 transition-colors truncate">{ev.title}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Legend */}
          <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl p-4 shadow-sm">
            <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-3">Event Categories</p>
            <div className="space-y-2">
              {(Object.keys(CAT) as EventCategory[]).map(cat => {
                const c = CAT[cat];
                const Icon = c.icon;
                return (
                  <div key={cat} className="flex items-center gap-2">
                    <div className={`w-5 h-5 rounded-md ${c.dot} flex items-center justify-center`}>
                      <Icon className="w-3 h-3 text-white" />
                    </div>
                    <span className="text-xs font-bold text-slate-600">{c.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Day Events */}
          {selectedDay && view === "month" && (() => {
            const selEvs = eventsOnDate(selectedDay);
            const dateObj = new Date(selectedDay + "T12:00:00");
            if (!selEvs.length && selectedDay !== todStr) return null;
            return (
              <div className="bg-white/70 backdrop-blur-xl border border-white/80 rounded-3xl p-5 shadow-md">
                <h3 className="font-black text-slate-800 text-sm mb-3">
                  {dateObj.getDate()} {MONTHS[dateObj.getMonth()]}
                  {selectedDay === todStr && <span className="ml-2 text-[10px] font-black bg-indigo-600 text-white px-2 py-0.5 rounded-full">Today</span>}
                </h3>
                {selEvs.length === 0 ? (
                  <div className="text-center py-4">
                    <AlertCircle className="w-6 h-6 text-slate-300 mx-auto mb-1" />
                    <p className="text-xs text-slate-400 font-bold">No events</p>
                    <button onClick={() => setAddingForDate(selectedDay)} className="mt-2 text-xs font-black text-indigo-600 hover:underline">+ Add one</button>
                  </div>
                ) : selEvs.map(ev => {
                  const cat = CAT[ev.category];
                  const Icon = cat.icon;
                  return (
                    <div key={ev.id} onClick={() => setViewingEvent(ev)}
                      className={`flex items-center gap-2 p-2.5 rounded-xl mb-2 border ${cat.border} ${cat.bg} cursor-pointer hover:shadow-sm transition-all`}>
                      <div className={`w-7 h-7 rounded-lg ${cat.pill} border ${cat.border} flex items-center justify-center flex-shrink-0`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-black text-slate-800 truncate">{ev.title}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </div>

      {/* ── Modals ── */}
      {notice && (
        <div role="status" className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white text-sm font-bold px-4 py-3 rounded-2xl shadow-lg flex items-center gap-2">
          <Check className="w-4 h-4" />{notice}
        </div>
      )}
      {viewingEvent && (
        <EventModal
          event={viewingEvent}
          onClose={() => setViewingEvent(null)}
          onEdit={() => { setEditingEvent(viewingEvent); setViewingEvent(null); }}
          onDeleted={onDeleted}
        />
      )}
      {(addingForDate || editingEvent) && (
        <EventFormModal
          defaultDate={addingForDate ?? todStr}
          editing={editingEvent}
          onClose={() => { setAddingForDate(null); setEditingEvent(null); }}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
