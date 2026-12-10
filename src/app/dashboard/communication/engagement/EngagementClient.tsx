"use client";

import React, { useMemo, useState } from "react";
import { Users, Calendar, Megaphone, ClipboardList, Plus, Search, MapPin, Target, Activity, TrendingUp, X } from "lucide-react";
import type { EngagementCampaign, EngagementEvent, EngagementSurvey } from "@prisma/client";
import { createCampaign, deleteCampaign, updateCampaign, createEvent, deleteEvent, updateEvent, createSurvey, deleteSurvey, updateSurvey } from "./actions";

type Tab = "campaigns" | "events" | "surveys";
type Result<T> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };

interface EngagementClientProps {
  initialCampaigns: EngagementCampaign[];
  initialEvents: EngagementEvent[];
  initialSurveys: EngagementSurvey[];
}

const emptyForm = { name: "", target: "", status: "Active", conversion: "", location: "", date: "", rsvps: "", responses: "" };
const CAMPAIGN_STATUSES = ["Active", "Scheduled", "Completed"];
const SURVEY_STATUSES = ["Active", "Closed"];

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export default function EngagementClient({ initialCampaigns, initialEvents, initialSurveys }: EngagementClientProps) {
  const [activeTab, setActiveTab] = useState<Tab>("campaigns");
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [events, setEvents] = useState(initialEvents);
  const [surveys, setSurveys] = useState(initialSurveys);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const q = search.trim().toLowerCase();
  const shownCampaigns = useMemo(() => campaigns.filter((c) => !q || `${c.name} ${c.target} ${c.status}`.toLowerCase().includes(q)), [campaigns, q]);
  const shownEvents = useMemo(() => events.filter((e) => !q || `${e.name} ${e.location}`.toLowerCase().includes(q)), [events, q]);
  const shownSurveys = useMemo(() => surveys.filter((s) => !q || `${s.name} ${s.audience} ${s.status}`.toLowerCase().includes(q)), [surveys, q]);

  const activeCampaignsCount = campaigns.filter((c) => c.status === "Active").length;
  const today = startOfToday();
  const upcomingEventsCount = events.filter((e) => new Date(e.date) >= today).length;
  const withConv = campaigns.filter((c) => c.conversion);
  const avgConversion = withConv.length ? Math.round(withConv.reduce((a, c) => a + (parseInt(c.conversion || "0", 10) || 0), 0) / withConv.length) : null;
  const totalResponses = surveys.reduce((a, s) => a + s.responses, 0);

  const flash = (type: "ok" | "err", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFieldErrors({});
    setFormError("");
    setShowForm(true);
  };

  const openEdit = (tab: Tab, id: string) => {
    setFieldErrors({});
    setFormError("");
    setEditingId(id);
    if (tab === "campaigns") {
      const c = campaigns.find((x) => x.id === id)!;
      setForm({ ...emptyForm, name: c.name, target: c.target, status: c.status, conversion: (c.conversion || "").replace(/%$/, "") });
    } else if (tab === "events") {
      const e = events.find((x) => x.id === id)!;
      setForm({ ...emptyForm, name: e.name, location: e.location, date: new Date(e.date).toISOString().slice(0, 10), rsvps: e.rsvps });
    } else {
      const s = surveys.find((x) => x.id === id)!;
      setForm({ ...emptyForm, name: s.name, target: s.audience, status: s.status, responses: String(s.responses) });
    }
    setShowForm(true);
  };

  function apply<T extends { id: string }>(res: Result<T>, setter: React.Dispatch<React.SetStateAction<T[]>>, label: string) {
    if (!res.ok) {
      setFieldErrors(res.fieldErrors || {});
      setFormError(res.error);
      return false;
    }
    setter((prev) => (editingId ? prev.map((x) => (x.id === res.data.id ? res.data : x)) : [res.data, ...prev]));
    flash("ok", `${label} ${editingId ? "updated" : "created"}.`);
    return true;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFieldErrors({});
    setFormError("");
    try {
      let ok = false;
      if (activeTab === "campaigns") {
        const payload = { name: form.name, target: form.target, status: form.status, conversion: form.conversion };
        const res = (editingId ? await updateCampaign(editingId, payload) : await createCampaign(payload)) as Result<EngagementCampaign>;
        ok = apply(res, setCampaigns, "Campaign");
      } else if (activeTab === "events") {
        const payload = { name: form.name, location: form.location, date: form.date, rsvps: form.rsvps };
        const res = (editingId ? await updateEvent(editingId, payload) : await createEvent(payload)) as Result<EngagementEvent>;
        ok = apply(res, setEvents, "Event");
        if (ok) setEvents((prev) => [...prev].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()));
      } else {
        const payload = { name: form.name, audience: form.target, status: form.status, responses: form.responses };
        const res = (editingId ? await updateSurvey(editingId, payload) : await createSurvey(payload)) as Result<EngagementSurvey>;
        ok = apply(res, setSurveys, "Survey");
      }
      if (ok) setShowForm(false);
    } catch (err) {
      console.error(err);
      setFormError("Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, tab: Tab) => {
    if (!confirm("Delete this record? This cannot be undone.")) return;
    setBusyId(id);
    try {
      const res = (tab === "campaigns" ? await deleteCampaign(id) : tab === "events" ? await deleteEvent(id) : await deleteSurvey(id)) as Result<string>;
      if (!res.ok) return flash("err", res.error);
      if (tab === "campaigns") setCampaigns((p) => p.filter((c) => c.id !== id));
      else if (tab === "events") setEvents((p) => p.filter((c) => c.id !== id));
      else setSurveys((p) => p.filter((c) => c.id !== id));
      flash("ok", "Deleted.");
    } catch {
      flash("err", "Could not delete. Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  const changeStatus = async (tab: "campaigns" | "surveys", id: string, status: string) => {
    setBusyId(id);
    try {
      if (tab === "campaigns") {
        const c = campaigns.find((x) => x.id === id)!;
        const res = (await updateCampaign(id, { name: c.name, target: c.target, status, conversion: c.conversion || "" })) as Result<EngagementCampaign>;
        if (!res.ok) return flash("err", res.error);
        setCampaigns((p) => p.map((x) => (x.id === id ? res.data : x)));
      } else {
        const s = surveys.find((x) => x.id === id)!;
        const res = (await updateSurvey(id, { name: s.name, audience: s.audience, status, responses: String(s.responses) })) as Result<EngagementSurvey>;
        if (!res.ok) return flash("err", res.error);
        setSurveys((p) => p.map((x) => (x.id === id ? res.data : x)));
      }
      flash("ok", `Status changed to ${status}.`);
    } catch {
      flash("err", "Could not change status. Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  const err = (k: string) => (fieldErrors[k] ? <p className="text-xs text-red-600 mt-1">{fieldErrors[k]}</p> : null);
  const input = "w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary-500";
  const label = activeTab === "campaigns" ? "Campaign" : activeTab === "events" ? "Event" : "Survey";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Stat icon={<TrendingUp className="w-6 h-6" />} tone="bg-indigo-50 text-indigo-600" title="Avg. Conversion" value={avgConversion === null ? "-" : `${avgConversion}%`} sub={`${withConv.length} campaign(s) with a conversion figure`} />
        <Stat icon={<Activity className="w-6 h-6" />} tone="bg-emerald-50 text-emerald-600" title="Active Campaigns" value={String(activeCampaignsCount)} sub={`${campaigns.length} campaign(s) in total`} />
        <Stat icon={<Calendar className="w-6 h-6" />} tone="bg-blue-50 text-blue-600" title="Upcoming Events" value={String(upcomingEventsCount)} sub={`${totalResponses} survey response(s) recorded`} />
      </div>

      {notice && (
        <div className={`px-4 py-3 rounded-xl text-sm font-bold ${notice.type === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{notice.text}</div>
      )}

      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200/80 shadow-sm w-fit">
        {([["campaigns", "Campaigns", Megaphone], ["events", "Events & RSVPs", Calendar], ["surveys", "Surveys & Feedback", ClipboardList]] as const).map(([key, text, Icon]) => (
          <button key={key} onClick={() => { setActiveTab(key); setSearch(""); }}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === key ? "bg-secondary-500 text-white shadow-sm" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"}`}>
            <Icon className="w-4 h-4" /> {text}
          </button>
        ))}
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden min-h-[400px]">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
          <div className="flex items-center gap-2 w-full md:w-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${activeTab}...`} className="w-full md:w-80 pl-9 pr-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" />
          </div>
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm shadow-sm">
            <Plus className="w-4 h-4" /> New {label}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Name</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">{activeTab === "events" ? "Date & Location" : "Audience"}</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Metrics</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeTab === "campaigns" && shownCampaigns.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50">
                  <td className="py-4 px-6 font-bold text-slate-800">{item.name}</td>
                  <td className="py-4 px-6"><span className="flex items-center gap-1.5 text-sm text-slate-600 font-medium"><Target className="w-4 h-4 text-slate-400" /> {item.target}</span></td>
                  <td className="py-4 px-6 font-bold text-primary-600">{item.conversion ? `${item.conversion} conv.` : "-"}</td>
                  <td className="py-4 px-6">
                    <select aria-label="Campaign status" value={item.status} disabled={busyId === item.id} onChange={(e) => changeStatus("campaigns", item.id, e.target.value)} className="text-xs font-bold border border-slate-200 rounded-lg px-2 py-1 bg-white">
                      {CAMPAIGN_STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <RowActions busy={busyId === item.id} onEdit={() => openEdit("campaigns", item.id)} onDelete={() => handleDelete(item.id, "campaigns")} />
                </tr>
              ))}
              {activeTab === "events" && shownEvents.map((item) => {
                const upcoming = new Date(item.date) >= today;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/50">
                    <td className="py-4 px-6 font-bold text-slate-800">{item.name}</td>
                    <td className="py-4 px-6">
                      <div className="flex flex-col gap-1">
                        <span className="text-sm font-bold text-slate-700">{new Date(item.date).toLocaleDateString()}</span>
                        <span className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="w-3 h-3" /> {item.location}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6 font-bold text-indigo-600">{item.rsvps} RSVPs</td>
                    <td className="py-4 px-6"><span className={`px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-lg ${upcoming ? "bg-blue-100 text-blue-700" : "bg-slate-200 text-slate-600"}`}>{upcoming ? "Upcoming" : "Past"}</span></td>
                    <RowActions busy={busyId === item.id} onEdit={() => openEdit("events", item.id)} onDelete={() => handleDelete(item.id, "events")} />
                  </tr>
                );
              })}
              {activeTab === "surveys" && shownSurveys.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50">
                  <td className="py-4 px-6 font-bold text-slate-800">{item.name}</td>
                  <td className="py-4 px-6"><span className="flex items-center gap-1.5 text-sm text-slate-600 font-medium"><Users className="w-4 h-4 text-slate-400" /> {item.audience}</span></td>
                  <td className="py-4 px-6 font-bold text-emerald-600">{item.responses} Responses</td>
                  <td className="py-4 px-6">
                    <select aria-label="Survey status" value={item.status} disabled={busyId === item.id} onChange={(e) => changeStatus("surveys", item.id, e.target.value)} className="text-xs font-bold border border-slate-200 rounded-lg px-2 py-1 bg-white">
                      {SURVEY_STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <RowActions busy={busyId === item.id} onEdit={() => openEdit("surveys", item.id)} onDelete={() => handleDelete(item.id, "surveys")} />
                </tr>
              ))}
              {((activeTab === "campaigns" && shownCampaigns.length === 0) || (activeTab === "events" && shownEvents.length === 0) || (activeTab === "surveys" && shownSurveys.length === 0)) && (
                <tr><td colSpan={5} className="py-8 text-center text-slate-500 font-medium">{q ? `No ${activeTab} match "${search}".` : `No ${activeTab} yet. Use "New ${label}" to add one.`}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="font-bold text-slate-800">{editingId ? "Edit" : "Create"} {label}</h3>
              <button onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600" aria-label="Close"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
              {formError && <p className="text-sm font-bold text-red-600 bg-red-50 rounded-lg px-3 py-2">{formError}</p>}
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Name *</label>
                <input name="name" type="text" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={input} />
                {err("name")}
              </div>
              {activeTab !== "events" && (
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">{activeTab === "campaigns" ? "Target audience *" : "Audience *"}</label>
                  <input name="target" type="text" placeholder="e.g. All Parents, Grade 6 students" value={form.target} onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))} className={input} />
                  {err(activeTab === "campaigns" ? "target" : "audience")}
                </div>
              )}
              {activeTab !== "events" && (
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Status</label>
                  <select name="status" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className={input}>
                    {(activeTab === "campaigns" ? CAMPAIGN_STATUSES : SURVEY_STATUSES).map((s) => <option key={s}>{s}</option>)}
                  </select>
                  {err("status")}
                </div>
              )}
              {activeTab === "campaigns" && (
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Conversion % (optional)</label>
                  <input name="conversion" type="number" min={0} max={100} value={form.conversion} onChange={(e) => setForm((f) => ({ ...f, conversion: e.target.value }))} className={input} />
                  {err("conversion")}
                </div>
              )}
              {activeTab === "surveys" && (
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Responses received</label>
                  <input name="responses" type="number" min={0} value={form.responses} onChange={(e) => setForm((f) => ({ ...f, responses: e.target.value }))} className={input} />
                  {err("responses")}
                </div>
              )}
              {activeTab === "events" && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Date *</label>
                    <input name="date" type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className={input} />
                    {err("date")}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Location *</label>
                    <input name="location" type="text" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} className={input} />
                    {err("location")}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">RSVPs (e.g. 12 or 12/40)</label>
                    <input name="rsvps" type="text" value={form.rsvps} onChange={(e) => setForm((f) => ({ ...f, rsvps: e.target.value }))} className={input} />
                    {err("rsvps")}
                  </div>
                </>
              )}
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 font-bold text-slate-600 text-sm">Cancel</button>
                <button type="submit" disabled={saving} className="px-6 py-2 bg-primary-900 text-white font-bold rounded-xl text-sm disabled:opacity-50">{saving ? "Saving..." : "Save"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ icon, tone, title, value, sub }: { icon: React.ReactNode; tone: string; title: string; value: string; sub: string }) {
  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-4">
      <div className={`p-3 rounded-xl ${tone}`}>{icon}</div>
      <div>
        <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">{title}</p>
        <h3 className="text-2xl font-black text-slate-800">{value}</h3>
        <p className="text-xs font-bold text-slate-500 mt-1">{sub}</p>
      </div>
    </div>
  );
}

function RowActions({ busy, onEdit, onDelete }: { busy: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <td className="py-4 px-6 text-right">
      <div className="flex justify-end gap-2">
        <button onClick={onEdit} disabled={busy} className="text-white bg-primary-900 hover:bg-primary-800 px-4 py-1.5 rounded-lg font-bold text-xs disabled:opacity-50">Edit</button>
        <button onClick={onDelete} disabled={busy} className="text-red-600 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-lg font-bold text-xs disabled:opacity-50">{busy ? "..." : "Delete"}</button>
      </div>
    </td>
  );
}
