"use client";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, Calendar, Users, MapPin, Clock, Edit2, Trash2, X } from "lucide-react";
import { createEvent, updateEvent, deleteEvent } from "@/app/actions/scheduling";

type SchoolEvent = {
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
};

const TYPES = ["Academic", "Sports", "Cultural", "Meeting", "Holiday", "Other"];
const STATUSES = [
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];
const PAGE_SIZE = 15;

const toDay = (d: string | Date) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

const blank = { title: "", type: "Academic", date: "", startTime: "", endTime: "", location: "", audience: "Whole School", description: "", status: "SCHEDULED" };

export default function EventsClient({ events, openNew }: { events: SchoolEvent[]; openNew: boolean }) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("ALL");
  const [when, setWhen] = useState<"UPCOMING" | "PAST" | "ALL">("UPCOMING");
  const [page, setPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(openNew);
  const [editing, setEditing] = useState<SchoolEvent | null>(null);
  const [formData, setFormData] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const today = toDay(new Date());
  // What the school sees: scheduled events in the past read as "Awaiting update".
  const displayStatus = (e: SchoolEvent) => {
    if (e.status === "CANCELLED") return "Cancelled";
    if (e.status === "COMPLETED") return "Completed";
    const d = toDay(e.date);
    if (d === today) return "Today";
    return d > today ? "Upcoming" : "Awaiting update";
  };
  const statusStyle: Record<string, string> = {
    Upcoming: "bg-blue-100/80 text-blue-700 border-blue-200",
    Today: "bg-emerald-100/80 text-emerald-700 border-emerald-200",
    Completed: "bg-slate-100/80 text-slate-700 border-slate-200",
    Cancelled: "bg-rose-100/80 text-rose-700 border-rose-200",
    "Awaiting update": "bg-amber-100/80 text-amber-700 border-amber-200",
  };

  const q = searchQuery.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      events
        .filter((e) => filterType === "ALL" || e.type === filterType)
        .filter((e) => when === "ALL" || (when === "UPCOMING" ? toDay(e.date) >= today : toDay(e.date) < today))
        .filter((e) => !q || e.title.toLowerCase().includes(q) || (e.location || "").toLowerCase().includes(q) || e.audience.toLowerCase().includes(q))
        .sort((a, b) => (when === "PAST" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date))),
    [events, filterType, when, q, today]
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const upcomingCount = events.filter((e) => e.status === "SCHEDULED" && toDay(e.date) >= today).length;
  const completedCount = events.filter((e) => e.status === "COMPLETED").length;
  const academicCount = events.filter((e) => e.type === "Academic").length;

  const openAdd = () => {
    setEditing(null);
    setFormData(blank);
    setFormError(null);
    setIsModalOpen(true);
  };
  const openEdit = (e: SchoolEvent) => {
    setEditing(e);
    setFormData({
      title: e.title, type: e.type, date: toDay(e.date), startTime: e.startTime || "", endTime: e.endTime || "",
      location: e.location || "", audience: e.audience, description: e.description || "", status: e.status,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const res = editing ? await updateEvent(editing.id, formData) : await createEvent(formData);
      if (!res.success) return setFormError(res.error || "Could not save the event.");
      setIsModalOpen(false);
      setError(null);
      setNotice(`${formData.title.trim()} ${editing ? "updated" : "added"}.`);
      if (!editing && formData.date < today) setWhen("ALL");
      router.refresh();
    } catch (err) {
      console.error(err);
      setFormError("Could not save the event. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (e: SchoolEvent) => {
    if (!confirm(`Delete the event "${e.title}"?`)) return;
    setBusyId(e.id);
    setNotice(null);
    try {
      const res = await deleteEvent(e.id);
      if (!res.success) return setError(res.error || "Could not delete the event.");
      setError(null);
      setNotice(`${e.title} deleted.`);
      router.refresh();
    } catch (err) {
      console.error(err);
      setError("Could not delete the event. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  };

  const field = "w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-900";

  return (
    <div className="space-y-6">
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

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: "Total Events", value: events.length, color: "text-slate-800" },
          { label: "Upcoming", value: upcomingCount, color: "text-blue-700" },
          { label: "Completed", value: completedCount, color: "text-slate-600" },
          { label: "Academic", value: academicCount, color: "text-primary-800" },
        ].map((c) => (
          <div key={c.label} className="bg-white/60 backdrop-blur-xl p-5 rounded-3xl border border-white/60 shadow-lg">
            <h3 className="text-sm font-bold text-slate-500">{c.label}</h3>
            <p className={`text-3xl font-black mt-1 ${c.color}`}>{c.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/60 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[400px]">
        <div className="p-5 border-b border-slate-200/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative w-full lg:max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input type="text" placeholder="Search events, places, audiences..." aria-label="Search events" value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
              className="w-full pl-10 pr-4 py-2.5 text-sm font-bold bg-white/80 border border-slate-200/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-900" />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select aria-label="When" value={when} onChange={(e) => { setWhen(e.target.value as any); setPage(1); }} className="px-4 py-2.5 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700">
              <option value="UPCOMING">Upcoming</option>
              <option value="PAST">Past</option>
              <option value="ALL">All dates</option>
            </select>
            <select aria-label="Event type" value={filterType} onChange={(e) => { setFilterType(e.target.value); setPage(1); }} className="px-4 py-2.5 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700">
              <option value="ALL">All event types</option>
              {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-primary-900 rounded-xl hover:bg-primary-800 shadow-sm">
              <Plus className="w-4 h-4" /> Add Event
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50/50 text-[10px] uppercase font-black text-slate-500 border-b border-slate-200/60 tracking-wider">
              <tr>
                <th className="px-6 py-4">Event</th>
                <th className="px-6 py-4">Date &amp; Time</th>
                <th className="px-6 py-4">Location &amp; Audience</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {rows.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-10 text-center text-slate-500 font-medium">{events.length ? "No events match these filters." : "No events yet. Add the first school event."}</td></tr>
              ) : (
                rows.map((e) => {
                  const st = displayStatus(e);
                  return (
                    <tr key={e.id} className="hover:bg-white/80 transition-colors">
                      <td className="px-6 py-4">
                        <p className="font-bold text-slate-800">{e.title}</p>
                        <span className="text-[10px] font-black text-primary-700 bg-primary-50 px-1.5 py-0.5 rounded">{e.type}</span>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-slate-700 flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-slate-400" />{new Date(e.date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>
                        <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5 mt-0.5"><Clock className="w-3.5 h-3.5 text-slate-400" />{e.startTime ? `${e.startTime}${e.endTime ? `–${e.endTime}` : ""}` : "All day"}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-slate-700 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400" />{e.location || "Not set"}</p>
                        <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5 mt-0.5"><Users className="w-3.5 h-3.5 text-slate-400" />{e.audience}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold border ${statusStyle[st]}`}>{st}</span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button onClick={() => openEdit(e)} aria-label={`Edit ${e.title}`} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"><Edit2 className="w-4 h-4" /></button>
                          <button onClick={() => handleDelete(e)} disabled={busyId === e.id} aria-label={`Delete ${e.title}`} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60">
          <span className="font-bold">Showing {rows.length} of {filtered.length} · Page {currentPage} of {pageCount}</span>
          <div className="flex gap-1">
            <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">Prev</button>
            <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-800">{editing ? "Edit Event" : "Add Event"}</h2>
              <button onClick={() => setIsModalOpen(false)} aria-label="Close" className="p-2 text-slate-400 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 overflow-y-auto">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>}
              <div>
                <label htmlFor="ev-title" className="block text-sm font-bold text-slate-700 mb-1.5">Event Title</label>
                <input id="ev-title" required maxLength={120} value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} className={field} placeholder="e.g. Science Fair" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ev-type" className="block text-sm font-bold text-slate-700 mb-1.5">Type</label>
                  <select id="ev-type" value={formData.type} onChange={(e) => setFormData({ ...formData, type: e.target.value })} className={field}>
                    {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="ev-date" className="block text-sm font-bold text-slate-700 mb-1.5">Date</label>
                  <input id="ev-date" type="date" required value={formData.date} onChange={(e) => setFormData({ ...formData, date: e.target.value })} className={field} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ev-start" className="block text-sm font-bold text-slate-700 mb-1.5">Start Time <span className="font-medium text-slate-400">(blank = all day)</span></label>
                  <input id="ev-start" type="time" value={formData.startTime} onChange={(e) => setFormData({ ...formData, startTime: e.target.value })} className={field} />
                </div>
                <div>
                  <label htmlFor="ev-end" className="block text-sm font-bold text-slate-700 mb-1.5">End Time</label>
                  <input id="ev-end" type="time" value={formData.endTime} onChange={(e) => setFormData({ ...formData, endTime: e.target.value })} className={field} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ev-location" className="block text-sm font-bold text-slate-700 mb-1.5">Location</label>
                  <input id="ev-location" maxLength={120} value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} className={field} placeholder="e.g. Main Hall" />
                </div>
                <div>
                  <label htmlFor="ev-audience" className="block text-sm font-bold text-slate-700 mb-1.5">Audience</label>
                  <input id="ev-audience" maxLength={120} value={formData.audience} onChange={(e) => setFormData({ ...formData, audience: e.target.value })} className={field} placeholder="e.g. Grade 4 parents" />
                </div>
              </div>
              <div>
                <label htmlFor="ev-desc" className="block text-sm font-bold text-slate-700 mb-1.5">Description <span className="font-medium text-slate-400">(optional)</span></label>
                <textarea id="ev-desc" rows={3} maxLength={2000} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className={field} />
              </div>
              {editing && (
                <div>
                  <label htmlFor="ev-status" className="block text-sm font-bold text-slate-700 mb-1.5">Status</label>
                  <select id="ev-status" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={field}>
                    {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
              )}
              <div className="pt-2 flex items-center justify-end gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-sm disabled:opacity-50">{saving ? "Saving..." : "Save Event"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
