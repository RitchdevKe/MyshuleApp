"use client";

import React, { useMemo, useState, useTransition } from "react";
import { Users, Calendar, Megaphone, ClipboardList, Plus, Search, MapPin, Target, TrendingUp, Activity, X, Pencil, Trash2, CheckCircle2, AlertCircle } from "lucide-react";
import type { EngagementCampaign, EngagementEvent, EngagementSurvey } from "@prisma/client";
import {
  createCampaign, updateCampaign, deleteCampaign,
  createEvent, updateEvent, deleteEvent,
  createSurvey, updateSurvey, deleteSurvey,
} from "@/app/actions/student-life/engagement";

type Tab = "campaigns" | "events" | "surveys";

interface EngagementClientProps {
  initialCampaigns: EngagementCampaign[];
  initialEvents: EngagementEvent[];
  initialSurveys: EngagementSurvey[];
  userNames: Record<string, string>;
}

type FormState = {
  name: string;
  target: string; // campaign target / survey audience
  status: string;
  conversion: string;
  date: string;
  location: string;
  rsvps: string;
  responses: string;
};

const EMPTY_FORM: FormState = { name: "", target: "", status: "Active", conversion: "", date: "", location: "", rsvps: "", responses: "" };

function toDateInput(d: Date | string) {
  const date = new Date(d);
  const off = date.getTimezoneOffset();
  return new Date(date.getTime() - off * 60000).toISOString().slice(0, 10);
}

const inputCls = (err?: string) =>
  `w-full border rounded-xl px-4 py-2.5 text-sm focus:outline-none ${err ? "border-red-400 focus:border-red-500" : "border-slate-200 focus:border-primary-500"}`;

export default function EngagementClient({ initialCampaigns, initialEvents, initialSurveys, userNames }: EngagementClientProps) {
  const [activeTab, setActiveTab] = useState<Tab>("campaigns");
  const [isPending, startTransition] = useTransition();

  const [campaigns, setCampaigns] = useState<EngagementCampaign[]>(initialCampaigns);
  const [events, setEvents] = useState<EngagementEvent[]>(initialEvents);
  const [surveys, setSurveys] = useState<EngagementSurvey[]>(initialSurveys);

  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const flash = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    // Ask the engagement layout to refresh its header stats.
    // Deferred so the stats request is not entangled with this transition (keeps buttons responsive).
    if (type === "success") setTimeout(() => window.dispatchEvent(new Event("engagement:changed")), 0);
    setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 5000);
  };

  const singular = activeTab === "campaigns" ? "campaign" : activeTab === "events" ? "event" : "survey";
  // Rows created in this session are not in the server-loaded name map yet.
  const [mine, setMine] = useState<Set<string>>(new Set());
  const addedBy = (id: string | null) => (id && userNames[id]) || (id && mine.has(id) ? "You" : "—");
  const noteMine = (createdById: string | null) => {
    if (createdById && !userNames[createdById]) setMine((s) => new Set(s).add(createdById));
  };

  // ---- Stats (all derived from real rows) ----
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const in30 = new Date(startOfToday.getTime() + 30 * 86400000);
  const activeCampaignsCount = campaigns.filter((c) => c.status === "Active").length;
  const upcomingEventsCount = events.filter((e) => new Date(e.date) >= startOfToday && new Date(e.date) <= in30).length;
  const withConversion = campaigns.filter((c) => c.conversion && !isNaN(parseInt(c.conversion, 10)));
  const avgConversion = withConversion.length
    ? Math.round(withConversion.reduce((a, c) => a + parseInt(c.conversion as string, 10), 0) / withConversion.length)
    : null;
  const totalResponses = surveys.reduce((a, s) => a + s.responses, 0);

  // ---- Search ----
  const q = search.trim().toLowerCase();
  const filteredCampaigns = useMemo(() => campaigns.filter((c) => !q || c.name.toLowerCase().includes(q) || c.target.toLowerCase().includes(q)), [campaigns, q]);
  const filteredEvents = useMemo(() => events.filter((e) => !q || e.name.toLowerCase().includes(q) || e.location.toLowerCase().includes(q)), [events, q]);
  const filteredSurveys = useMemo(() => surveys.filter((s) => !q || s.name.toLowerCase().includes(q) || s.audience.toLowerCase().includes(q)), [surveys, q]);

  // ---- Form ----
  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, date: toDateInput(new Date()) });
    setFieldErrors({});
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (row: EngagementCampaign | EngagementEvent | EngagementSurvey) => {
    setEditingId(row.id);
    setFieldErrors({});
    setFormError(null);
    if (activeTab === "campaigns") {
      const c = row as EngagementCampaign;
      setForm({ ...EMPTY_FORM, name: c.name, target: c.target, status: c.status, conversion: c.conversion ? c.conversion.replace(/%$/, "") : "" });
    } else if (activeTab === "events") {
      const e = row as EngagementEvent;
      setForm({ ...EMPTY_FORM, name: e.name, date: toDateInput(e.date), location: e.location, rsvps: e.rsvps });
    } else {
      const s = row as EngagementSurvey;
      setForm({ ...EMPTY_FORM, name: s.name, target: s.audience, status: s.status, responses: String(s.responses) });
    }
    setShowForm(true);
  };

  const closeForm = () => {
    if (isPending) return;
    setShowForm(false);
    setEditingId(null);
  };

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const v = e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
    setFieldErrors((fe) => {
      const key = k === "target" && activeTab === "surveys" ? "audience" : k;
      if (!fe[key]) return fe;
      const next = { ...fe };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    // Client-side checks mirror the server so the user gets instant feedback.
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "Name is required.";
    if (activeTab === "campaigns" && !form.target.trim()) errs.target = "Target audience is required.";
    if (activeTab === "surveys" && !form.target.trim()) errs.audience = "Audience is required.";
    if (activeTab === "events") {
      if (!form.date) errs.date = "A valid date is required.";
      if (!form.location.trim()) errs.location = "Location is required.";
    }
    if (Object.keys(errs).length) {
      setFieldErrors(errs);
      return;
    }

    const isEdit = !!editingId;
    startTransition(async () => {
      if (activeTab === "campaigns") {
        const payload = { name: form.name, target: form.target, status: form.status, conversion: form.conversion };
        const res = isEdit ? await updateCampaign(editingId!, payload) : await createCampaign(payload);
        if (!res.ok) {
          setFieldErrors(res.fieldErrors ?? {});
          setFormError(res.error);
          return;
        }
        noteMine(res.data.createdById);
        setCampaigns((prev) => (isEdit ? prev.map((c) => (c.id === res.data.id ? res.data : c)) : [res.data, ...prev]));
      } else if (activeTab === "events") {
        const payload = { name: form.name, date: form.date, location: form.location, rsvps: form.rsvps };
        const res = isEdit ? await updateEvent(editingId!, payload) : await createEvent(payload);
        if (!res.ok) {
          setFieldErrors(res.fieldErrors ?? {});
          setFormError(res.error);
          return;
        }
        noteMine(res.data.createdById);
        setEvents((prev) =>
          (isEdit ? prev.map((x) => (x.id === res.data.id ? res.data : x)) : [...prev, res.data]).sort((a, b) => +new Date(a.date) - +new Date(b.date)),
        );
      } else {
        const payload = { name: form.name, audience: form.target, status: form.status, responses: form.responses };
        const res = isEdit ? await updateSurvey(editingId!, payload) : await createSurvey(payload);
        if (!res.ok) {
          setFieldErrors(res.fieldErrors ?? {});
          setFormError(res.error);
          return;
        }
        noteMine(res.data.createdById);
        setSurveys((prev) => (isEdit ? prev.map((s) => (s.id === res.data.id ? res.data : s)) : [res.data, ...prev]));
      }
      setShowForm(false);
      setEditingId(null);
      flash("success", `${singular[0].toUpperCase()}${singular.slice(1)} "${form.name.trim()}" ${isEdit ? "updated" : "created"}.`);
    });
  };

  const handleDelete = (id: string, name: string, type: "campaign" | "event" | "survey") => {
    if (!confirm(`Delete ${type} "${name}"? This cannot be undone.`)) return;
    startTransition(async () => {
      const res = type === "campaign" ? await deleteCampaign(id) : type === "event" ? await deleteEvent(id) : await deleteSurvey(id);
      if (!res.ok) {
        flash("error", res.error);
        return;
      }
      if (type === "campaign") setCampaigns((p) => p.filter((c) => c.id !== id));
      else if (type === "event") setEvents((p) => p.filter((e) => e.id !== id));
      else setSurveys((p) => p.filter((s) => s.id !== id));
      flash("success", `${type[0].toUpperCase()}${type.slice(1)} "${name}" deleted.`);
    });
  };

  const toggleStatus = (row: EngagementCampaign | EngagementSurvey, type: "campaign" | "survey") => {
    startTransition(async () => {
      if (type === "campaign") {
        const c = row as EngagementCampaign;
        const next = c.status === "Active" ? "Completed" : "Active";
        const res = await updateCampaign(c.id, { name: c.name, target: c.target, status: next, conversion: c.conversion ?? "" });
        if (!res.ok) return flash("error", res.error);
        setCampaigns((p) => p.map((x) => (x.id === c.id ? res.data : x)));
        flash("success", `Campaign "${c.name}" marked ${next}.`);
      } else {
        const s = row as EngagementSurvey;
        const next = s.status === "Active" ? "Closed" : "Active";
        const res = await updateSurvey(s.id, { name: s.name, audience: s.audience, status: next, responses: String(s.responses) });
        if (!res.ok) return flash("error", res.error);
        setSurveys((p) => p.map((x) => (x.id === s.id ? res.data : x)));
        flash("success", `Survey "${s.name}" marked ${next}.`);
      }
    });
  };

  const eventStatus = (d: Date) => (new Date(d) >= startOfToday ? { label: "Upcoming", cls: "bg-blue-100 text-blue-700" } : { label: "Past", cls: "bg-slate-200 text-slate-600" });

  const FieldError = ({ name }: { name: string }) => (fieldErrors[name] ? <p className="text-xs font-bold text-red-600 mt-1">{fieldErrors[name]}</p> : null);

  const tabBtn = (id: Tab, label: string, Icon: React.ElementType) => (
    <button
      onClick={() => { setActiveTab(id); setSearch(""); }}
      className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === id ? "bg-secondary-500 text-white shadow-sm" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"}`}
    >
      <Icon className="w-4 h-4" /> {label}
    </button>
  );

  const actionBtns = (onEdit: () => void, onDelete: () => void) => (
    <div className="flex justify-end gap-2">
      <button onClick={onEdit} disabled={isPending} className="flex items-center gap-1 text-primary-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg font-bold text-xs disabled:opacity-50"><Pencil className="w-3.5 h-3.5" /> Edit</button>
      <button onClick={onDelete} disabled={isPending} className="flex items-center gap-1 text-red-600 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-lg font-bold text-xs disabled:opacity-50"><Trash2 className="w-3.5 h-3.5" /> Delete</button>
    </div>
  );

  const emptyRow = (text: string) => (
    <tr><td colSpan={6} className="py-10 text-center text-slate-500 font-medium">{text}</td></tr>
  );

  return (
    <div className="space-y-6 p-6">
      {notice && (
        <div role="status" className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold border ${notice.type === "success" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"}`}>
          {notice.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />} {notice.text}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl"><TrendingUp className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">Avg. Conversion</p>
            <h3 className="text-2xl font-black text-slate-800">{avgConversion === null ? "—" : `${avgConversion}%`}</h3>
            <p className="text-xs font-bold text-slate-500 mt-1">{withConversion.length} campaign{withConversion.length === 1 ? "" : "s"} with a recorded rate</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl"><Activity className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">Active Campaigns</p>
            <h3 className="text-2xl font-black text-slate-800">{activeCampaignsCount}</h3>
            <p className="text-xs font-bold text-slate-500 mt-1">of {campaigns.length} total · {totalResponses} survey responses</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-xl"><Calendar className="w-6 h-6" /></div>
          <div>
            <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">Upcoming Events</p>
            <h3 className="text-2xl font-black text-slate-800">{upcomingEventsCount}</h3>
            <p className="text-xs font-bold text-slate-500 mt-1">Next 30 days</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200/80 shadow-sm w-fit">
        {tabBtn("campaigns", "Campaigns", Megaphone)}
        {tabBtn("events", "Events & RSVPs", Calendar)}
        {tabBtn("surveys", "Surveys & Feedback", ClipboardList)}
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden min-h-[400px]">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${activeTab}...`}
              className="w-full md:w-80 pl-9 pr-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <button onClick={openCreate} disabled={isPending} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm disabled:opacity-50">
            <Plus className="w-4 h-4" /> New {singular}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Name</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  {activeTab === "campaigns" ? "Target Audience" : activeTab === "events" ? "Date & Location" : "Audience"}
                </th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Metrics</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Added by</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeTab === "campaigns" && filteredCampaigns.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-4 px-6 font-bold text-slate-800">{item.name}</td>
                  <td className="py-4 px-6"><span className="flex items-center gap-1.5 text-sm text-slate-600 font-medium"><Target className="w-4 h-4 text-slate-400" /> {item.target}</span></td>
                  <td className="py-4 px-6 font-bold text-primary-600">{item.conversion ? `${item.conversion} conv.` : "No rate yet"}</td>
                  <td className="py-4 px-6">
                    <button title="Click to toggle Active / Completed" disabled={isPending} onClick={() => toggleStatus(item, "campaign")}
                      className={`px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-lg ${item.status === "Active" ? "bg-emerald-100 text-emerald-700" : item.status === "Scheduled" ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-600"}`}>{item.status}</button>
                  </td>
                  <td className="py-4 px-6 text-xs text-slate-500 font-medium">{addedBy(item.createdById)}</td>
                  <td className="py-4 px-6">{actionBtns(() => openEdit(item), () => handleDelete(item.id, item.name, "campaign"))}</td>
                </tr>
              ))}

              {activeTab === "events" && filteredEvents.map((item) => {
                const st = eventStatus(item.date);
                return (
                  <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-4 px-6 font-bold text-slate-800">{item.name}</td>
                    <td className="py-4 px-6">
                      <div className="flex flex-col gap-1">
                        <span className="text-sm font-bold text-slate-700">{new Date(item.date).toLocaleDateString()}</span>
                        <span className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="w-3 h-3" /> {item.location}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6 font-bold text-indigo-600">{item.rsvps} RSVPs</td>
                    <td className="py-4 px-6"><span className={`px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-lg ${st.cls}`}>{st.label}</span></td>
                    <td className="py-4 px-6 text-xs text-slate-500 font-medium">{addedBy(item.createdById)}</td>
                    <td className="py-4 px-6">{actionBtns(() => openEdit(item), () => handleDelete(item.id, item.name, "event"))}</td>
                  </tr>
                );
              })}

              {activeTab === "surveys" && filteredSurveys.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-4 px-6 font-bold text-slate-800">{item.name}</td>
                  <td className="py-4 px-6"><span className="flex items-center gap-1.5 text-sm text-slate-600 font-medium"><Users className="w-4 h-4 text-slate-400" /> {item.audience}</span></td>
                  <td className="py-4 px-6 font-bold text-emerald-600">{item.responses} responses</td>
                  <td className="py-4 px-6">
                    <button title="Click to toggle Active / Closed" disabled={isPending} onClick={() => toggleStatus(item, "survey")}
                      className={`px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-lg ${item.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{item.status}</button>
                  </td>
                  <td className="py-4 px-6 text-xs text-slate-500 font-medium">{addedBy(item.createdById)}</td>
                  <td className="py-4 px-6">{actionBtns(() => openEdit(item), () => handleDelete(item.id, item.name, "survey"))}</td>
                </tr>
              ))}

              {activeTab === "campaigns" && filteredCampaigns.length === 0 && emptyRow(campaigns.length ? "No campaigns match your search." : "No campaigns yet. Click \"New campaign\" to create one.")}
              {activeTab === "events" && filteredEvents.length === 0 && emptyRow(events.length ? "No events match your search." : "No events yet. Click \"New event\" to create one.")}
              {activeTab === "surveys" && filteredSurveys.length === 0 && emptyRow(surveys.length ? "No surveys match your search." : "No surveys yet. Click \"New survey\" to create one.")}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="font-bold text-slate-800">{editingId ? "Edit" : "Create"} {singular}</h3>
              <button onClick={closeForm} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
              {formError && <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold">{formError}</div>}
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Name *</label>
                <input name="name" type="text" value={form.name} onChange={set("name")} className={inputCls(fieldErrors.name)} />
                <FieldError name="name" />
              </div>

              {activeTab !== "events" && (
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">{activeTab === "campaigns" ? "Target audience *" : "Audience *"}</label>
                  <input name="target" type="text" placeholder={activeTab === "campaigns" ? "e.g. All Parents" : "e.g. Grade 7 students"} value={form.target} onChange={set("target")}
                    className={inputCls(fieldErrors.target || fieldErrors.audience)} />
                  <FieldError name={activeTab === "campaigns" ? "target" : "audience"} />
                </div>
              )}

              {activeTab !== "events" && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Status</label>
                    <select name="status" value={form.status} onChange={set("status")} className={inputCls(fieldErrors.status)}>
                      {(activeTab === "campaigns" ? ["Active", "Scheduled", "Completed"] : ["Active", "Closed"]).map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <FieldError name="status" />
                  </div>
                  {activeTab === "campaigns" ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Conversion % (optional)</label>
                      <input name="conversion" type="number" min={0} max={100} value={form.conversion} onChange={set("conversion")} className={inputCls(fieldErrors.conversion)} />
                      <FieldError name="conversion" />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Responses</label>
                      <input name="responses" type="number" min={0} value={form.responses} onChange={set("responses")} className={inputCls(fieldErrors.responses)} />
                      <FieldError name="responses" />
                    </div>
                  )}
                </div>
              )}

              {activeTab === "events" && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">Date *</label>
                      <input name="date" type="date" value={form.date} onChange={set("date")} className={inputCls(fieldErrors.date)} />
                      <FieldError name="date" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">RSVPs (e.g. 12/40)</label>
                      <input name="rsvps" type="text" value={form.rsvps} onChange={set("rsvps")} className={inputCls(fieldErrors.rsvps)} />
                      <FieldError name="rsvps" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Location *</label>
                    <input name="location" type="text" placeholder="e.g. Main Hall" value={form.location} onChange={set("location")} className={inputCls(fieldErrors.location)} />
                    <FieldError name="location" />
                  </div>
                </>
              )}

              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={closeForm} disabled={isPending} className="px-4 py-2 font-bold text-slate-600 text-sm">Cancel</button>
                <button type="submit" disabled={isPending} className="px-6 py-2 bg-primary-900 text-white font-bold rounded-xl text-sm disabled:opacity-50">
                  {isPending ? "Saving..." : editingId ? "Save changes" : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
