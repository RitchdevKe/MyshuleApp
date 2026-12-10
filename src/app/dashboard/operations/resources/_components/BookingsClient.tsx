"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CalendarClock, Monitor, Plus, Search, X, Edit, Trash2, CheckCircle2, XCircle } from "lucide-react";
import { createBooking, updateBooking, setBookingStatus, deleteBooking, getResourceData, type ResourceData } from "../actions";

type Kind = "FACILITY" | "EQUIPMENT";
type Booking = ResourceData["bookings"][number];

function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const fmt = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const badge: Record<string, string> = {
  CONFIRMED: "bg-emerald-50 text-emerald-700",
  PENDING: "bg-amber-50 text-amber-700",
  CANCELLED: "bg-slate-100 text-slate-500",
  COMPLETED: "bg-blue-50 text-blue-700",
};

export default function BookingsClient({ kind, initialData }: { kind: Kind; initialData: ResourceData }) {
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Booking | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ resourceId: "", title: "", bookedFor: "", startTime: "", endTime: "", notes: "", status: "CONFIRMED" });
  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(""), 4000); };

  const isFacility = kind === "FACILITY";
  const noun = isFacility ? "booking" : "checkout";
  const resources = isFacility
    ? data.facilities.map((f) => ({ id: f.id, label: `${f.name}${f.capacity ? ` (cap. ${f.capacity})` : ""}`, usable: f.status === "ACTIVE", note: f.status }))
    : data.assets.map((a) => ({ id: a.id, label: `${a.name} - ${a.assetTag}`, usable: a.status === "ACTIVE", note: a.status }));
  const bookings = data.bookings.filter((b) => b.kind === kind);
  const reload = async () => setData(await getResourceData());

  const openCreate = () => {
    const start = new Date();
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + 1);
    const end = new Date(start.getTime() + (isFacility ? 2 : 24) * 3600000);
    setEditing(null);
    setError("");
    setForm({ resourceId: "", title: "", bookedFor: "", startTime: toLocalInput(start), endTime: toLocalInput(end), notes: "", status: "CONFIRMED" });
    setShowModal(true);
  };
  const openEdit = (b: Booking) => {
    setEditing(b);
    setError("");
    setForm({ resourceId: b.resourceId, title: b.title, bookedFor: b.bookedFor ?? "", startTime: toLocalInput(new Date(b.startTime)), endTime: toLocalInput(new Date(b.endTime)), notes: b.notes ?? "", status: b.status });
    setShowModal(true);
  };

  const save = async () => {
    if (!form.resourceId) return setError(isFacility ? "Select a facility." : "Select the equipment.");
    if (!form.title.trim()) return setError("Purpose / title is required.");
    if (!form.startTime || !form.endTime) return setError("Start and end times are required.");
    if (new Date(form.endTime) <= new Date(form.startTime)) return setError("End time must be after the start time.");
    setError("");
    setSaving(true);
    try {
      const payload = { ...form, kind, startTime: new Date(form.startTime).toISOString(), endTime: new Date(form.endTime).toISOString() };
      const res = editing ? await updateBooking(editing.id, payload) : await createBooking(payload);
      if (!res.success) { setError(res.error); return; }
      setShowModal(false);
      flash(editing ? "Booking updated." : isFacility ? "Facility booked." : "Equipment checked out.");
      await reload();
    } finally { setSaving(false); }
  };

  const changeStatus = async (b: Booking, status: string, msg: string) => {
    if (status === "CANCELLED" && !confirm(`Cancel "${b.title}"?`)) return;
    setBusyId(b.id);
    try {
      const res = await setBookingStatus(b.id, status);
      if (!res.success) { alert(res.error); return; }
      flash(msg);
      await reload();
    } finally { setBusyId(null); }
  };
  const remove = async (b: Booking) => {
    if (!confirm(`Delete "${b.title}" permanently?`)) return;
    setBusyId(b.id);
    try {
      const res = await deleteBooking(b.id);
      if (!res.success) { alert(res.error); return; }
      flash("Booking deleted.");
      await reload();
    } finally { setBusyId(null); }
  };

  const q = search.trim().toLowerCase();
  const filtered = bookings.filter((b) =>
    (statusFilter === "ALL" || (statusFilter === "ACTIVE" ? b.status === "PENDING" || b.status === "CONFIRMED" : b.status === statusFilter)) &&
    (!q || b.title.toLowerCase().includes(q) || b.resourceName.toLowerCase().includes(q) || (b.bookedFor ?? "").toLowerCase().includes(q))
  );
  const now = Date.now();
  const activeNow = bookings.filter((b) => (b.status === "CONFIRMED" || b.status === "PENDING") && new Date(b.startTime).getTime() <= now && new Date(b.endTime).getTime() > now).length;
  const upcoming = bookings.filter((b) => (b.status === "CONFIRMED" || b.status === "PENDING") && new Date(b.startTime).getTime() > now).length;
  const pending = bookings.filter((b) => b.status === "PENDING").length;
  const Icon = isFacility ? CalendarClock : Monitor;

  return (
    <div className="space-y-6">
      {notice && <div role="status" className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 text-sm font-bold">{notice}</div>}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: isFacility ? "In use now" : "Checked out now", value: activeNow },
          { label: "Upcoming", value: upcoming },
          { label: "Pending approval", value: pending },
        ].map((k) => (
          <div key={k.label} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">{k.label}</p>
            <h3 className="text-2xl font-black text-slate-800">{k.value}</h3>
          </div>
        ))}
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-primary-50 text-primary-700 rounded-2xl hidden md:block"><Icon className="w-6 h-6" /></div>
            <div>
              <h2 className="text-lg font-black text-slate-800">{isFacility ? "Facility Bookings" : "Equipment Checkout"}</h2>
              <p className="text-sm font-medium text-slate-500">{isFacility ? "Reserve halls, labs, fields and rooms. Overlapping bookings are blocked." : "Check equipment out to staff or classes and record returns."}</p>
            </div>
          </div>
          <button onClick={openCreate} disabled={resources.length === 0} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm disabled:opacity-50">
            <Plus className="w-4 h-4" /> {isFacility ? "New Booking" : "Check Out Equipment"}
          </button>
        </div>

        {resources.length === 0 && (
          <div className="p-5 bg-amber-50 border-b border-amber-100 text-sm font-medium text-amber-800">
            {isFacility ? "No facilities are registered for your school yet." : "No active equipment is registered for your school yet."}{" "}
            <Link href={isFacility ? "/dashboard/operations/assets/facilities" : "/dashboard/operations/assets/register"} className="font-bold underline">
              {isFacility ? "Add facilities" : "Add assets"}
            </Link>{" "}first.
          </div>
        )}

        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${isFacility ? "facility" : "equipment"}, purpose, person...`} className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm">
            <option value="ACTIVE">Pending & confirmed</option>
            <option value="ALL">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="COMPLETED">{isFacility ? "Completed" : "Returned"}</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">{isFacility ? "Facility" : "Equipment"}</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Purpose</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">When</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 && (
                <tr><td colSpan={5} className="py-12 text-center text-slate-400 text-sm">{bookings.length === 0 ? `No ${noun}s yet.` : `No ${noun}s match this filter.`}</td></tr>
              )}
              {filtered.map((b) => {
                const open = b.status === "PENDING" || b.status === "CONFIRMED";
                return (
                  <tr key={b.id} className="hover:bg-slate-50/50">
                    <td className="py-4 px-6 font-bold text-slate-800 text-sm">{b.resourceName}</td>
                    <td className="py-4 px-6">
                      <p className="text-sm font-bold text-slate-700">{b.title}</p>
                      {b.bookedFor && <p className="text-xs text-slate-500">For: {b.bookedFor}</p>}
                      {b.addedBy && <p className="text-[10px] text-slate-400">Added by {b.addedBy}</p>}
                    </td>
                    <td className="py-4 px-6 text-xs text-slate-600">
                      <div>{fmt(b.startTime)}</div>
                      <div className="text-slate-400">to {fmt(b.endTime)}</div>
                    </td>
                    <td className="py-4 px-6">
                      <span className={`px-2.5 py-1 text-[11px] font-black uppercase tracking-wider rounded-lg ${badge[b.status] ?? "bg-slate-100 text-slate-600"}`}>
                        {!isFacility && b.status === "COMPLETED" ? "RETURNED" : b.status}
                      </span>
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex justify-end gap-1 flex-wrap">
                        {b.status === "PENDING" && (
                          <button disabled={busyId === b.id} onClick={() => changeStatus(b, "CONFIRMED", "Booking confirmed.")} className="text-xs font-bold text-emerald-700 border border-emerald-200 hover:bg-emerald-50 px-2.5 py-1.5 rounded-lg disabled:opacity-50">Confirm</button>
                        )}
                        {open && (
                          <button disabled={busyId === b.id} onClick={() => changeStatus(b, "COMPLETED", isFacility ? "Booking completed." : "Equipment returned.")} className="text-xs font-bold text-blue-700 border border-blue-200 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg disabled:opacity-50 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> {isFacility ? "Complete" : "Return"}
                          </button>
                        )}
                        {open && (
                          <button disabled={busyId === b.id} onClick={() => openEdit(b)} className="text-xs font-bold text-primary-700 border border-primary-100 hover:bg-primary-50 px-2.5 py-1.5 rounded-lg disabled:opacity-50 flex items-center gap-1"><Edit className="w-3.5 h-3.5" /> Edit</button>
                        )}
                        {open && (
                          <button disabled={busyId === b.id} onClick={() => changeStatus(b, "CANCELLED", "Booking cancelled.")} className="text-xs font-bold text-amber-700 border border-amber-200 hover:bg-amber-50 px-2.5 py-1.5 rounded-lg disabled:opacity-50 flex items-center gap-1"><XCircle className="w-3.5 h-3.5" /> Cancel</button>
                        )}
                        <button disabled={busyId === b.id} onClick={() => remove(b)} title="Delete" className="text-rose-500 hover:bg-rose-50 p-1.5 rounded-lg disabled:opacity-50"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-lg font-black text-slate-800">{editing ? "Edit booking" : isFacility ? "New facility booking" : "Check out equipment"}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-sm font-bold text-slate-700 mb-1 block">{isFacility ? "Facility" : "Equipment"} *</label>
                <select value={form.resourceId} onChange={(e) => setForm((p) => ({ ...p, resourceId: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                  <option value="">Select...</option>
                  {resources.map((r) => <option key={r.id} value={r.id} disabled={!r.usable}>{r.label}{r.usable ? "" : ` (${r.note.toLowerCase()})`}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm font-bold text-slate-700 mb-1 block">Purpose / title *</label>
                <input value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder={isFacility ? "e.g. Form 3 chemistry practical" : "e.g. Projector for staff meeting"} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
              </div>
              <div>
                <label className="text-sm font-bold text-slate-700 mb-1 block">{isFacility ? "Booked for" : "Checked out to"}</label>
                <input value={form.bookedFor} onChange={(e) => setForm((p) => ({ ...p, bookedFor: e.target.value }))} placeholder="Person, class or department" className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-bold text-slate-700 mb-1 block">Start *</label>
                  <input type="datetime-local" value={form.startTime} onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
                </div>
                <div>
                  <label className="text-sm font-bold text-slate-700 mb-1 block">{isFacility ? "End" : "Due back"} *</label>
                  <input type="datetime-local" value={form.endTime} onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-bold text-slate-700 mb-1 block">Status</label>
                  <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm">
                    <option value="CONFIRMED">Confirmed</option>
                    <option value="PENDING">Pending approval</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-sm font-bold text-slate-700 mb-1 block">Notes</label>
                <textarea value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} rows={2} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm resize-none" />
              </div>
              {error && <p role="alert" className="text-sm font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">{error}</p>}
            </div>
            <div className="p-5 border-t border-slate-200 flex justify-end gap-3">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl">Cancel</button>
              <button onClick={save} disabled={saving} className="px-4 py-2 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl disabled:opacity-50">{saving ? "Saving..." : "Save"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
