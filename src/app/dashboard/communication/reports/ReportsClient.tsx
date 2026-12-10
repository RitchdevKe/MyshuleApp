"use client";

import React, { useState } from "react";
import { BarChart3, FileText, Zap, Search, Plus, Mail, MessageCircle, AlertTriangle, Edit, Trash2, X, Download } from "lucide-react";
import { MessageTemplate, CommunicationTrigger } from "@prisma/client";
import { createMessageTemplate, updateMessageTemplate, deleteMessageTemplate, createCommunicationTrigger, updateCommunicationTrigger, deleteCommunicationTrigger, getAnalytics } from "./actions";
import type { CommunicationAnalytics } from "./actions";

type Template = MessageTemplate;
type Trigger = CommunicationTrigger & { template?: MessageTemplate | null };

interface ReportsAutomationClientProps {
  initialTemplates: Template[];
  initialTriggers: Trigger[];
  analytics: CommunicationAnalytics;
}

export default function ReportsAutomationClient({ initialTemplates, initialTriggers, analytics: initialAnalytics }: ReportsAutomationClientProps) {
  const [activeTab, setActiveTab] = useState("analytics");
  const [searchTerm, setSearchTerm] = useState("");
  const [templates, setTemplates] = useState<Template[]>(initialTemplates);
  const [triggers, setTriggers] = useState<Trigger[]>(initialTriggers);
  const [analytics, setAnalytics] = useState<CommunicationAnalytics>(initialAnalytics);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");

  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isTriggerModalOpen, setIsTriggerModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [editingTrigger, setEditingTrigger] = useState<Trigger | null>(null);
  const [templateForm, setTemplateForm] = useState({ name: "", channel: "EMAIL", subject: "", body: "", isActive: true });
  const [triggerForm, setTriggerForm] = useState({ event: "", channel: "EMAIL", templateId: "", isActive: true });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const initialTemplatesForPicker = templates;
  const filteredTemplates = templates.filter(t => t.name.toLowerCase().includes(searchTerm.toLowerCase()));
  const filteredTriggers = triggers.filter(t => t.event.toLowerCase().includes(searchTerm.toLowerCase()));

  const flash = (type: "ok" | "err", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };
  const fe = (k: string) => (fieldErrors[k] ? <p className="text-xs text-red-600 mt-1">{fieldErrors[k]}</p> : null);

  const applyFilter = async (f: string, t: string) => {
    if (f && t && f > t) return flash("err", "The 'From' date must be on or before the 'To' date.");
    setLoadingAnalytics(true);
    try {
      setAnalytics(await getAnalytics(f || null, t || null));
    } catch {
      flash("err", "Could not load the figures. Please try again.");
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const exportCsv = () => {
    const rows: (string | number)[][] = [["Metric", "Value"], ["Period from", analytics.from || "all time"], ["Period to", analytics.to || "today"],
      ["Communication log entries", analytics.logs.total],
      ...Object.entries(analytics.logs.byChannel).map(([k, v]) => [`Log entries - ${k}`, v]),
      ...Object.entries(analytics.logs.byStatus).map(([k, v]) => [`Log status - ${k}`, v]),
      ["SMS delivered", analytics.smsDelivered], ["SMS total", analytics.smsTotal],
      ["Conversations", analytics.conversations], ["Messages", analytics.messages], ["Announcements", analytics.announcements],
      ["Engagement campaigns", analytics.engagement.campaigns], ["Active campaigns", analytics.engagement.activeCampaigns],
      ["Engagement events", analytics.engagement.events], ["Surveys", analytics.engagement.surveys], ["Survey responses", analytics.engagement.surveyResponses],
      ["Active templates", templates.filter(t => t.isActive).length], ["Active workflows", triggers.filter(t => t.isActive).length]];
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `communication-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Templates
  const handleOpenTemplateModal = (template?: Template) => {
    setFieldErrors({}); setFormError("");
    if (template) {
      setEditingTemplate(template);
      setTemplateForm({ name: template.name, channel: template.channel, subject: template.subject || "", body: template.body, isActive: template.isActive });
    } else {
      setEditingTemplate(null);
      setTemplateForm({ name: "", channel: "EMAIL", subject: "", body: "", isActive: true });
    }
    setIsTemplateModalOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true); setFieldErrors({}); setFormError("");
    try {
      const res = editingTemplate ? await updateMessageTemplate(editingTemplate.id, templateForm) : await createMessageTemplate(templateForm);
      if (!res.ok) { setFieldErrors(res.fieldErrors || {}); setFormError(res.error); return; }
      setTemplates(prev => editingTemplate ? prev.map(t => t.id === res.data.id ? res.data : t) : [res.data, ...prev]);
      setTriggers(prev => prev.map(tr => tr.templateId === res.data.id ? { ...tr, template: res.data } : tr));
      setIsTemplateModalOpen(false);
      flash("ok", `Template ${editingTemplate ? "updated" : "created"}.`);
    } catch {
      setFormError("Could not save the template. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (!confirm("Delete this template? This cannot be undone.")) return;
    try {
      const res = await deleteMessageTemplate(id);
      if (!res.ok) return flash("err", res.error);
      setTemplates(prev => prev.filter(t => t.id !== id));
      flash("ok", "Template deleted.");
    } catch {
      flash("err", "Could not delete the template. Please try again.");
    }
  };

  // Triggers
  const handleOpenTriggerModal = (trigger?: Trigger) => {
    setFieldErrors({}); setFormError("");
    if (trigger) {
      setEditingTrigger(trigger);
      setTriggerForm({ event: trigger.event, channel: trigger.channel, templateId: trigger.templateId || "", isActive: trigger.isActive });
    } else {
      setEditingTrigger(null);
      setTriggerForm({ event: "", channel: "EMAIL", templateId: "", isActive: true });
    }
    setIsTriggerModalOpen(true);
  };

  const handleSaveTrigger = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true); setFieldErrors({}); setFormError("");
    try {
      const payload = { ...triggerForm, templateId: triggerForm.templateId || null };
      const res = editingTrigger ? await updateCommunicationTrigger(editingTrigger.id, payload) : await createCommunicationTrigger(payload);
      if (!res.ok) { setFieldErrors(res.fieldErrors || {}); setFormError(res.error); return; }
      setTriggers(prev => (editingTrigger ? prev.map(t => t.id === res.data.id ? res.data : t) : [...prev, res.data]).sort((a, b) => a.event.localeCompare(b.event)));
      setIsTriggerModalOpen(false);
      flash("ok", `Workflow ${editingTrigger ? "updated" : "created"}.`);
    } catch {
      setFormError("Could not save the workflow. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteTrigger = async (id: string) => {
    if (!confirm("Delete this workflow? This cannot be undone.")) return;
    try {
      const res = await deleteCommunicationTrigger(id);
      if (!res.ok) return flash("err", res.error);
      setTriggers(prev => prev.filter(t => t.id !== id));
      flash("ok", "Workflow deleted.");
    } catch {
      flash("err", "Could not delete the workflow. Please try again.");
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div className={`px-4 py-3 rounded-xl text-sm font-bold ${notice.type === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{notice.text}</div>
      )}
      {/* Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200/80 shadow-sm w-fit">
        <button 
           onClick={() => { setActiveTab('analytics'); setSearchTerm(""); }}
           className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === 'analytics' ? 'bg-secondary-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}
        >
           <BarChart3 className="w-4 h-4" /> Analytics & Reports
        </button>
        <button 
           onClick={() => { setActiveTab('templates'); setSearchTerm(""); }}
           className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === 'templates' ? 'bg-secondary-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}
        >
           <FileText className="w-4 h-4" /> Message Templates
        </button>
        <button 
           onClick={() => { setActiveTab('automation'); setSearchTerm(""); }}
           className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === 'automation' ? 'bg-secondary-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}
        >
           <Zap className="w-4 h-4" /> Automated Workflows
        </button>
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden min-h-[400px]">
        {/* Header Actions */}
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
           <div className="flex items-center gap-2 w-full md:w-auto relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input 
                type="text" 
                placeholder={`Search ${activeTab}...`} 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full md:w-80 pl-9 pr-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" 
              />
           </div>
           {activeTab === 'templates' && (
              <button onClick={() => handleOpenTemplateModal()} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20">
                 <Plus className="w-4 h-4" />
                 Create Template
              </button>
           )}
           {activeTab === 'automation' && (
              <button onClick={() => handleOpenTriggerModal()} className="flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm transition-all shadow-sm shadow-primary-900/20">
                 <Plus className="w-4 h-4" />
                 Create Workflow
              </button>
           )}
        </div>

        {/* Dynamic Content */}
        <div className="p-6">
           {activeTab === 'analytics' && (
              <div className="space-y-6">
                 <div className="flex flex-wrap items-end gap-3">
                    <div>
                       <label className="block text-xs font-bold text-slate-500 mb-1">From</label>
                       <input type="date" aria-label="From date" value={from} onChange={e => setFrom(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl text-sm" />
                    </div>
                    <div>
                       <label className="block text-xs font-bold text-slate-500 mb-1">To</label>
                       <input type="date" aria-label="To date" value={to} onChange={e => setTo(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl text-sm" />
                    </div>
                    <button onClick={() => applyFilter(from, to)} disabled={loadingAnalytics} className="px-4 py-2 bg-primary-900 text-white rounded-xl font-bold text-sm disabled:opacity-50">{loadingAnalytics ? "Loading..." : "Apply"}</button>
                    {(from || to) && <button onClick={() => { setFrom(""); setTo(""); applyFilter("", ""); }} disabled={loadingAnalytics} className="px-4 py-2 text-slate-600 font-bold text-sm">Clear</button>}
                    <button onClick={exportCsv} className="ml-auto flex items-center gap-2 px-4 py-2 border border-slate-200 bg-white text-slate-700 rounded-xl font-bold text-sm"><Download className="w-4 h-4" /> Export CSV</button>
                 </div>
                 <p className="text-xs font-bold text-slate-500">{analytics.from || analytics.to ? `Period: ${analytics.from || "start"} to ${analytics.to || "today"}` : "All time"} - counted from this school's records.</p>
                 <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <Card title="Communication Log Entries" value={analytics.logs.total} sub={Object.entries(analytics.logs.byChannel).map(([k, v]) => `${k}: ${v}`).join(" / ") || "No messages logged yet"} />
                    <Card title="SMS Delivery Rate" value={analytics.smsTotal > 0 ? `${Math.round((analytics.smsDelivered / analytics.smsTotal) * 100)}%` : "-"} sub={`${analytics.smsDelivered} / ${analytics.smsTotal} SMS confirmed delivered`} />
                    <Card title="Failed" value={analytics.logs.byStatus.FAILED ?? 0} sub={Object.entries(analytics.logs.byStatus).map(([k, v]) => `${k}: ${v}`).join(" / ") || "No log entries"} />
                    <Card title="Announcements" value={analytics.announcements} sub="Published in this period" />
                    <Card title="Conversations / Messages" value={`${analytics.conversations} / ${analytics.messages}`} sub="Direct messaging" />
                    <Card title="Engagement" value={`${analytics.engagement.activeCampaigns} active`} sub={`${analytics.engagement.campaigns} campaigns, ${analytics.engagement.events} events, ${analytics.engagement.surveys} surveys (${analytics.engagement.surveyResponses} responses)`} />
                    <Card title="Active Templates" value={templates.filter(t => t.isActive).length} sub={`${templates.length} template(s) in total`} />
                    <Card title="Active Workflows" value={triggers.filter(t => t.isActive).length} sub={`${triggers.length} workflow(s) in total`} />
                 </div>
              </div>
           )}

           {activeTab === 'templates' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredTemplates.length === 0 ? (
                     <div className="col-span-full py-10 text-center text-slate-500">
                        No templates found. Create one to get started.
                     </div>
                  ) : filteredTemplates.map((tpl: any) => (
                     <div key={tpl.id} className="border border-slate-200 p-5 rounded-2xl hover:border-primary-400 hover:shadow-md transition-all group relative">
                        <div className="flex justify-between items-start mb-4">
                           <div className={`p-2 rounded-lg ${tpl.channel === 'EMAIL' ? 'bg-blue-50 text-blue-600' : tpl.channel === 'SMS' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                              {tpl.channel === 'EMAIL' ? <Mail className="w-5 h-5" /> : tpl.channel === 'SMS' ? <MessageCircle className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
                           </div>
                           <div className="flex items-center gap-2">
                             {!tpl.isActive && <span className="text-[10px] font-black uppercase tracking-wider text-rose-500 bg-rose-50 px-2 py-1 rounded">INACTIVE</span>}
                             <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 bg-slate-100 px-2 py-1 rounded">{tpl.channel}</span>
                           </div>
                       </div>
                       <h4 className="font-bold text-slate-800 mb-1">{tpl.name}</h4>
                       <p className="text-sm text-slate-500 font-medium line-clamp-2">{tpl.subject || "No Subject"}</p>
                       <p className="text-xs text-slate-400 mt-2 line-clamp-2">{tpl.body}</p>

                       <div className="absolute top-4 right-4 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                         <button onClick={() => handleOpenTemplateModal(tpl)} className="p-1.5 bg-white text-slate-500 hover:text-primary-600 rounded-md shadow-sm border border-slate-200">
                           <Edit className="w-4 h-4" />
                         </button>
                         <button onClick={() => handleDeleteTemplate(tpl.id)} className="p-1.5 bg-white text-slate-500 hover:text-rose-600 rounded-md shadow-sm border border-slate-200">
                           <Trash2 className="w-4 h-4" />
                         </button>
                       </div>
                    </div>
                  ))}
              </div>
           )}

           {activeTab === 'automation' && (
              <div className="space-y-4">
                  {filteredTriggers.length === 0 ? (
                     <div className="py-10 text-center text-slate-500">
                        No automated workflows found. Create one to get started.
                     </div>
                  ) : filteredTriggers.map((workflow: any) => (
                    <div key={workflow.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 border border-slate-200 rounded-2xl hover:bg-slate-50 transition-colors gap-4">
                       <div>
                          <h4 className="font-bold text-slate-800">{workflow.event}</h4>
                          <div className="flex items-center gap-3 mt-1 text-xs text-slate-500 font-medium">
                             <span>Channel: {workflow.channel}</span>
                             {workflow.template && (
                                <>
                                  <span>•</span>
                                  <span>Template: {workflow.template.name}</span>
                                </>
                             )}
                          </div>
                       </div>
                       <div className="flex items-center gap-4 self-end sm:self-auto">
                          <span className={`px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-lg ${workflow.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                             {workflow.isActive ? "Active" : "Paused"}
                          </span>
                          <button onClick={() => handleOpenTriggerModal(workflow)} className="flex items-center gap-1 p-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl transition-colors font-bold text-sm shadow-sm">
                             <Edit className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDeleteTrigger(workflow.id)} className="flex items-center gap-1 p-2 bg-white border border-slate-200 text-slate-700 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors font-bold text-sm shadow-sm">
                             <Trash2 className="w-4 h-4" />
                          </button>
                       </div>
                    </div>
                  ))}
              </div>
           )}
        </div>
      </div>

      {/* Template Modal */}
      {isTemplateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="font-bold text-lg text-slate-800">{editingTemplate ? "Edit Template" : "Create Template"}</h3>
              <button onClick={() => setIsTemplateModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <form id="template-form" onSubmit={handleSaveTemplate} noValidate className="space-y-4">
                {formError && <p className="text-sm font-bold text-red-600 bg-red-50 rounded-lg px-3 py-2">{formError}</p>}
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Name</label>
                  <input 
                    required type="text" 
                    value={templateForm.name} 
                    onChange={e => setTemplateForm({...templateForm, name: e.target.value})}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" 
                    placeholder="e.g. Welcome Email"
                  />
                  {fe("name")}
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Channel</label>
                  <select 
                    value={templateForm.channel} 
                    onChange={e => setTemplateForm({...templateForm, channel: e.target.value})}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="EMAIL">Email</option>
                    <option value="SMS">SMS</option>
                    <option value="BOTH">Both</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Subject (for Email)</label>
                  <input 
                    type="text" 
                    value={templateForm.subject} 
                    onChange={e => setTemplateForm({...templateForm, subject: e.target.value})}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" 
                  />
                  {fe("subject")}
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Body</label>
                  <textarea 
                    required 
                    rows={4}
                    value={templateForm.body} 
                    onChange={e => setTemplateForm({...templateForm, body: e.target.value})}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" 
                  />
                  {fe("body")}
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <input 
                    type="checkbox" 
                    id="template-active" 
                    checked={templateForm.isActive} 
                    onChange={e => setTemplateForm({...templateForm, isActive: e.target.checked})}
                    className="rounded text-primary-600 focus:ring-primary-500 w-4 h-4"
                  />
                  <label htmlFor="template-active" className="text-sm font-medium text-slate-700">Active</label>
                </div>
              </form>
            </div>
            <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
              <button 
                type="button" 
                onClick={() => setIsTemplateModalOpen(false)} 
                className="px-4 py-2 text-slate-600 font-bold hover:bg-slate-200 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button 
                form="template-form" 
                type="submit" 
                disabled={isSubmitting}
                className="px-6 py-2 bg-primary-900 hover:bg-primary-800 text-white font-bold rounded-xl transition-all disabled:opacity-50"
              >
                {isSubmitting ? "Saving..." : "Save Template"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Trigger Modal */}
      {isTriggerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="font-bold text-lg text-slate-800">{editingTrigger ? "Edit Workflow" : "Create Workflow"}</h3>
              <button onClick={() => setIsTriggerModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <form id="trigger-form" onSubmit={handleSaveTrigger} noValidate className="space-y-4">
                {formError && <p className="text-sm font-bold text-red-600 bg-red-50 rounded-lg px-3 py-2">{formError}</p>}
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Event Trigger</label>
                  <input 
                    required type="text" 
                    value={triggerForm.event} 
                    onChange={e => setTriggerForm({...triggerForm, event: e.target.value})}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500" 
                    placeholder="e.g. On Enrollment"
                  />
                  {fe("event")}
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Channel</label>
                  <select 
                    value={triggerForm.channel} 
                    onChange={e => setTriggerForm({...triggerForm, channel: e.target.value})}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="EMAIL">Email</option>
                    <option value="SMS">SMS</option>
                    <option value="BOTH">Both</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Message Template</label>
                  <select 
                    value={triggerForm.templateId} 
                    onChange={e => setTriggerForm({...triggerForm, templateId: e.target.value})}
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">-- Select Template --</option>
                    {initialTemplatesForPicker.filter(t => t.isActive || t.id === triggerForm.templateId).map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.channel})</option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-500 mt-1">Optional. Select a template to automatically send on this event.</p>
                  {fe("templateId")}
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <input 
                    type="checkbox" 
                    id="trigger-active" 
                    checked={triggerForm.isActive} 
                    onChange={e => setTriggerForm({...triggerForm, isActive: e.target.checked})}
                    className="rounded text-primary-600 focus:ring-primary-500 w-4 h-4"
                  />
                  <label htmlFor="trigger-active" className="text-sm font-medium text-slate-700">Active (Workflow is enabled)</label>
                </div>
              </form>
            </div>
            <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
              <button 
                type="button" 
                onClick={() => setIsTriggerModalOpen(false)} 
                className="px-4 py-2 text-slate-600 font-bold hover:bg-slate-200 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button 
                form="trigger-form" 
                type="submit" 
                disabled={isSubmitting}
                className="px-6 py-2 bg-primary-900 hover:bg-primary-800 text-white font-bold rounded-xl transition-all disabled:opacity-50"
              >
                {isSubmitting ? "Saving..." : "Save Workflow"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ title, value, sub }: { title: string; value: string | number; sub: string }) {
  return (
    <div className="bg-slate-50 border border-slate-200/60 p-5 rounded-2xl">
      <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-2">{title}</p>
      <h3 className="text-3xl font-black text-slate-800">{typeof value === "number" ? value.toLocaleString() : value}</h3>
      <p className="text-xs font-bold text-slate-500 mt-2">{sub}</p>
    </div>
  );
}
