"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Vote, Users, Search, Play, CheckCircle2, AlertCircle, Plus, Edit2, Trash2, X, BarChart3, UserCheck, Shield, Trophy, Lock, Save } from "lucide-react";
import {
  createElection, updateElection, deleteElection, setElectionStatus,
  addElectionCandidate, deleteElectionCandidate, recordCandidateVotes, publishElectionResults,
} from "../actions";

type Candidate = { id: string; name: string; role: string; votes: number };
type Election = { id: string; title: string; date: string; status: string; audience: string; voters: number; addedBy: string | null; candidates: Candidate[] };
type StudentOpt = { id: string; name: string; admissionNumber: string; className: string };
type FormState = { title: string; status: string; date: string; audience: string; voters: number | string };

/** Ballots cast = most votes cast for any one position; turnout = ballots / eligible voters. */
const calculateTurnout = (e: Election) => {
  if (!e.voters) return 0;
  const perRole = new Map<string, number>();
  e.candidates.forEach((c) => perRole.set(c.role.toLowerCase(), (perRole.get(c.role.toLowerCase()) ?? 0) + c.votes));
  return Math.min(100, Math.round((Math.max(0, ...perRole.values()) / e.voters) * 100));
};

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function ElectionsClient({ elections: initial, students, positionTitles, voterDefaults }: {
  elections: Election[]; students: StudentOpt[]; positionTitles: string[]; voterDefaults: Record<string, number>;
}) {
  const [elections, setElections] = useState<Election[]>(initial);
  useEffect(() => setElections(initial), [initial]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [candError, setCandError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isElectionModalOpen, setIsElectionModalOpen] = useState(false);
  const [editing, setEditing] = useState<Election | null>(null);
  const [activeElectionId, setActiveElectionId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({ title: "", status: "Upcoming", date: "", audience: "Students", voters: 0 });
  const [candidateForm, setCandidateForm] = useState({ studentId: "", role: "" });
  const [voteDrafts, setVoteDrafts] = useState<Record<string, string>>({});

  const filtered = useMemo(() => elections.filter((e) => e.title.toLowerCase().includes(searchQuery.trim().toLowerCase())), [elections, searchQuery]);
  const liveCount = elections.filter((e) => e.status === "Live").length;
  const completed = elections.filter((e) => e.status === "Completed" && e.voters > 0);
  const avgTurnout = completed.length ? Math.round(completed.reduce((a, e) => a + calculateTurnout(e), 0) / completed.length) : null;
  const openVoters = elections.filter((e) => e.status !== "Completed").reduce((a, e) => a + (e.voters || 0), 0);
  const activeElection = elections.find((e) => e.id === activeElectionId) ?? null;

  const done = (msg: string) => {
    setNotice({ type: "success", text: msg });
    window.dispatchEvent(new Event("leadership:changed"));
  };
  const fail = (msg: string) => setNotice({ type: "error", text: msg });
  const patch = (id: string, fn: (e: Election) => Election) => setElections((prev) => prev.map((e) => (e.id === id ? fn(e) : e)));

  const openElectionModal = (e?: Election) => {
    setFormError(null);
    if (e) {
      setEditing(e);
      setForm({ title: e.title, status: e.status, date: e.date.slice(0, 10), audience: e.audience, voters: e.voters });
    } else {
      setEditing(null);
      setForm({ title: "", status: "Upcoming", date: localToday(), audience: "Students", voters: voterDefaults.Students ?? 0 });
    }
    setIsElectionModalOpen(true);
  };

  const handleSaveElection = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    if (!form.title.trim()) { setFormError("Election title is required."); return; }
    if (!form.date) { setFormError("Election date is required."); return; }
    const voters = Number(form.voters);
    if (!Number.isInteger(voters) || voters < 0) { setFormError("Eligible voters must be a whole number, 0 or more."); return; }
    const payload = { ...form, voters };
    setBusy(true);
    const res = editing ? await updateElection(editing.id, payload) : await createElection(payload);
    setBusy(false);
    if (!res.ok) { setFormError(res.error); return; }
    if (editing) patch(editing.id, (e) => ({ ...e, title: form.title.trim(), status: form.status, date: new Date(form.date).toISOString(), audience: form.audience, voters }));
    else setElections((prev) => [{ id: res.id ?? `tmp-${Date.now()}`, title: form.title.trim(), status: form.status, date: new Date(form.date).toISOString(), audience: form.audience, voters, addedBy: "You", candidates: [] }, ...prev]);
    setIsElectionModalOpen(false);
    done(res.message);
  };

  const handleStatus = async (e: Election, status: string) => {
    const verb = status === "Live" ? "Open voting for" : status === "Completed" ? "Close" : "Reopen";
    if (!window.confirm(`${verb} "${e.title}"?`)) return;
    setBusy(true);
    const res = await setElectionStatus(e.id, status);
    setBusy(false);
    if (!res.ok) return fail(res.error);
    patch(e.id, (x) => ({ ...x, status }));
    done(res.message);
  };

  const handleDeleteElection = async (e: Election) => {
    if (!window.confirm(`Delete "${e.title}" and all its candidates? This cannot be undone.`)) return;
    setBusy(true);
    const res = await deleteElection(e.id);
    setBusy(false);
    if (!res.ok) return fail(res.error);
    setElections((prev) => prev.filter((x) => x.id !== e.id));
    if (activeElectionId === e.id) setActiveElectionId(null);
    done(res.message);
  };

  const handlePublish = async (e: Election) => {
    if (!window.confirm(`Publish the winners of "${e.title}" into leadership positions? Current holders of those posts will be replaced.`)) return;
    setBusy(true);
    const res = await publishElectionResults(e.id);
    setBusy(false);
    if (!res.ok) return fail(res.error);
    done(res.message);
  };

  const handleAddCandidate = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setCandError(null);
    if (!activeElection) return;
    if (!candidateForm.studentId) { setCandError("Choose a student."); return; }
    if (!candidateForm.role.trim()) { setCandError("Enter the position being contested."); return; }
    setBusy(true);
    const res = await addElectionCandidate(activeElection.id, candidateForm);
    setBusy(false);
    if (!res.ok) { setCandError(res.error); return; }
    const st = students.find((s) => s.id === candidateForm.studentId);
    patch(activeElection.id, (x) => ({ ...x, candidates: [...x.candidates, { id: res.id ?? `tmp-${Date.now()}`, name: st ? `${st.name} (${st.admissionNumber})` : "New candidate", role: candidateForm.role.trim(), votes: 0 }] }));
    setCandidateForm({ studentId: "", role: candidateForm.role });
    done(res.message);
  };

  const handleSaveVotes = async (c: Candidate) => {
    if (!activeElection) return;
    setCandError(null);
    const raw = voteDrafts[c.id];
    const votes = Number(raw);
    if (raw === undefined || raw === "" || !Number.isInteger(votes) || votes < 0) { setCandError("Votes must be a whole number, 0 or more."); return; }
    setBusy(true);
    const res = await recordCandidateVotes(c.id, votes);
    setBusy(false);
    if (!res.ok) { setCandError(res.error); return; }
    patch(activeElection.id, (x) => ({ ...x, candidates: x.candidates.map((k) => (k.id === c.id ? { ...k, votes } : k)) }));
    setVoteDrafts((d) => { const n = { ...d }; delete n[c.id]; return n; });
    done(res.message);
  };

  const handleDeleteCandidate = async (c: Candidate) => {
    if (!activeElection) return;
    if (!window.confirm(`Remove ${c.name} from this election?`)) return;
    setCandError(null);
    setBusy(true);
    const res = await deleteElectionCandidate(c.id);
    setBusy(false);
    if (!res.ok) { setCandError(res.error); return; }
    patch(activeElection.id, (x) => ({ ...x, candidates: x.candidates.filter((k) => k.id !== c.id) }));
    done(res.message);
  };

  // Group candidates by contested position, leader first.
  const candidateGroups = useMemo(() => {
    if (!activeElection) return [];
    const m = new Map<string, Candidate[]>();
    activeElection.candidates.forEach((c) => {
      const k = c.role.trim();
      const key = Array.from(m.keys()).find((x) => x.toLowerCase() === k.toLowerCase()) ?? k;
      m.set(key, [...(m.get(key) ?? []), c]);
    });
    return Array.from(m.entries()).map(([role, list]) => ({ role, list: [...list].sort((a, b) => b.votes - a.votes) }));
  }, [activeElection]);

  const inputCls = "w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500";

  return (
    <div className="p-6">
      {notice && (
        <div role="status" className={`mb-6 flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium ${notice.type === "success" ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-800"}`}>
          <span className="flex items-center gap-2">{notice.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: "Total Elections", value: elections.length, icon: Vote, cls: "bg-primary-50 text-primary-900" },
          { label: "Live Now", value: liveCount, icon: Play, cls: "bg-secondary-50 text-secondary-600" },
          { label: "Avg Turnout (closed)", value: avgTurnout === null ? "—" : `${avgTurnout}%`, icon: BarChart3, cls: "bg-green-50 text-green-600" },
          { label: "Eligible Voters (open)", value: openVoters, icon: Users, cls: "bg-amber-50 text-amber-600" },
        ].map((s) => (
          <div key={s.label} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${s.cls}`}><s.icon className="w-6 h-6" /></div>
            <div>
              <p className="text-sm font-medium text-slate-500">{s.label}</p>
              <p className="text-2xl font-black text-slate-800">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input type="text" placeholder="Search elections..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-secondary-500/20 focus:border-secondary-500 transition-all shadow-sm" />
        </div>
        <button onClick={() => openElectionModal()} disabled={busy} className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-secondary-500 rounded-xl hover:bg-secondary-600 transition-colors shadow-sm disabled:opacity-50">
          <Plus className="w-4 h-4" /> Create Election
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {filtered.length > 0 ? filtered.map((election) => {
          const turnout = calculateTurnout(election);
          return (
            <div key={election.id} data-election-id={election.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col relative group">
              <div className="absolute top-4 right-4 flex items-center gap-1">
                <button aria-label="Edit election" onClick={() => openElectionModal(election)} className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"><Edit2 className="w-4 h-4" /></button>
                <button aria-label="Delete election" onClick={() => handleDeleteElection(election)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 className="w-4 h-4" /></button>
              </div>

              <div className="flex items-center gap-3 mb-4 pr-16">
                <div className="w-12 h-12 rounded-xl bg-primary-50 flex items-center justify-center text-primary-900 shadow-inner">
                  {election.audience === "Staff" ? <Shield className="w-6 h-6" /> : <Vote className="w-6 h-6" />}
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{election.audience}</span>
                  {election.status === "Live" && <span className="flex items-center gap-1 text-secondary-600 text-[10px] font-black uppercase tracking-wider mt-0.5"><Play className="w-3 h-3 fill-current" /> Live</span>}
                  {election.status === "Upcoming" && <span className="flex items-center gap-1 text-amber-600 text-[10px] font-black uppercase tracking-wider mt-0.5"><AlertCircle className="w-3 h-3" /> Upcoming</span>}
                  {election.status === "Completed" && <span className="flex items-center gap-1 text-green-700 text-[10px] font-black uppercase tracking-wider mt-0.5"><CheckCircle2 className="w-3 h-3" /> Completed</span>}
                </div>
              </div>

              <h3 className="font-black text-lg text-slate-800 mb-1">{election.title}</h3>
              <p className="text-sm font-medium text-slate-500 mb-1">{new Date(election.date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</p>
              {election.addedBy && <p className="text-[10px] text-slate-400 mb-3">Added by {election.addedBy}</p>}

              <div className="mt-auto space-y-4 pt-4 border-t border-slate-100">
                <div className="flex justify-between text-xs font-bold text-slate-600">
                  <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> {election.voters} Eligible</span>
                  <span>{turnout}% Turnout</span>
                </div>
                {turnout > 0 && (
                  <div className="w-full bg-slate-100 rounded-full h-2">
                    <div className={`h-2 rounded-full ${election.status === "Live" ? "bg-secondary-500" : "bg-primary-500"}`} style={{ width: `${turnout}%` }} />
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-2">
                  <button onClick={() => { setCandError(null); setVoteDrafts({}); setActiveElectionId(election.id); }} className="flex-1 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-xl border border-slate-200 transition-colors">
                    {election.candidates.length} Candidate{election.candidates.length === 1 ? "" : "s"}
                  </button>
                  {election.status === "Upcoming" && (
                    <button disabled={busy} onClick={() => handleStatus(election, "Live")} className="flex-1 py-2 bg-secondary-500 hover:bg-secondary-600 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-50">Open Voting</button>
                  )}
                  {election.status === "Live" && (
                    <button disabled={busy} onClick={() => handleStatus(election, "Completed")} className="flex-1 py-2 bg-primary-900 hover:bg-primary-800 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-1"><Lock className="w-3 h-3" /> Close</button>
                  )}
                  {election.status === "Completed" && (
                    <button disabled={busy} onClick={() => handlePublish(election)} className="flex-1 py-2 bg-green-700 hover:bg-green-800 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-1"><Trophy className="w-3 h-3" /> Publish Winners</button>
                  )}
                </div>
              </div>
            </div>
          );
        }) : (
          <div className="col-span-full py-12 text-center text-slate-500 font-medium bg-white border border-dashed border-slate-200 rounded-2xl">
            {elections.length === 0 ? 'No elections yet. Click "Create Election" to set one up.' : `No elections found matching "${searchQuery}"`}
          </div>
        )}
      </div>

      {isElectionModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <h2 className="text-lg font-black text-slate-800">{editing ? "Edit Election" : "Create Election"}</h2>
              <button onClick={() => setIsElectionModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveElection} noValidate className="p-6 space-y-4">
              {formError && <div role="alert" className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{formError}</div>}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Title *</label>
                <input name="title" type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="e.g. 2026 Prefect Elections" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Status</label>
                  <select name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}>
                    <option value="Upcoming">Upcoming</option>
                    <option value="Live">Live</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Audience</label>
                  <select name="audience" value={form.audience}
                    onChange={(e) => setForm({ ...form, audience: e.target.value, voters: editing ? form.voters : voterDefaults[e.target.value] ?? form.voters })} className={inputCls}>
                    <option value="Students">Students</option>
                    <option value="Staff">Staff</option>
                    <option value="All">All</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Date *</label>
                  <input name="date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Eligible Voters</label>
                  <input name="voters" type="number" min="0" value={form.voters} onChange={(e) => setForm({ ...form, voters: e.target.value })} className={inputCls} />
                  <p className="text-[10px] text-slate-400 mt-1">Defaults to active {form.audience === "All" ? "students and staff" : form.audience.toLowerCase()}.</p>
                </div>
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setIsElectionModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-bold text-white bg-primary-600 hover:bg-primary-700 rounded-xl transition-colors disabled:opacity-50">
                  {busy ? "Saving..." : editing ? "Save Changes" : "Create Election"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeElection && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center p-6 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-black text-slate-800">Candidates</h2>
                <p className="text-sm font-medium text-slate-500">{activeElection.title} · {activeElection.status}</p>
              </div>
              <button onClick={() => setActiveElectionId(null)} className="text-slate-400 hover:text-slate-600 transition-colors"><X className="w-5 h-5" /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {candError && <div role="alert" className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{candError}</div>}
              {activeElection.status === "Upcoming" && activeElection.candidates.length > 0 && (
                <p className="text-xs text-slate-500">Open voting on the election card to start recording votes.</p>
              )}
              {candidateGroups.length > 0 ? candidateGroups.map((g) => (
                <div key={g.role}>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">{g.role}</h3>
                  <div className="space-y-2">
                    {g.list.map((c, i) => {
                      const canVote = activeElection.status !== "Upcoming" && !c.id.startsWith("tmp-");
                      const leading = i === 0 && c.votes > 0 && (!g.list[1] || g.list[1].votes < c.votes);
                      return (
                        <div key={c.id} data-candidate-id={c.id} className={`flex items-center justify-between p-3 border rounded-xl ${leading ? "bg-green-50 border-green-200" : "bg-slate-50 border-slate-200"}`}>
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700">{leading ? <Trophy className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}</div>
                            <div>
                              <h4 className="font-bold text-slate-800 text-sm">{c.name}</h4>
                              <p className="text-xs font-medium text-slate-500">{leading ? (activeElection.status === "Completed" ? "Winner" : "Leading") : c.role}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {canVote ? (
                              <>
                                <input aria-label={`Votes for ${c.name}`} type="number" min="0" value={voteDrafts[c.id] ?? String(c.votes)}
                                  onChange={(e) => setVoteDrafts({ ...voteDrafts, [c.id]: e.target.value })}
                                  className="w-20 px-2 py-1.5 border border-slate-200 rounded-lg text-sm text-right" />
                                <button aria-label="Save votes" disabled={busy || voteDrafts[c.id] === undefined || voteDrafts[c.id] === String(c.votes)} onClick={() => handleSaveVotes(c)}
                                  className="p-2 text-slate-500 hover:text-primary-700 hover:bg-primary-50 rounded-lg transition-colors disabled:opacity-30"><Save className="w-4 h-4" /></button>
                              </>
                            ) : (
                              <div className="text-right mr-2"><div className="font-black text-lg text-slate-800">{c.votes}</div><div className="text-[10px] font-bold text-slate-400 uppercase">Votes</div></div>
                            )}
                            {activeElection.status !== "Completed" && (
                              <button aria-label="Remove candidate" disabled={busy} onClick={() => handleDeleteCandidate(c)} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-30"><Trash2 className="w-4 h-4" /></button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )) : (
                <div className="text-center py-8 text-slate-500 font-medium">No candidates added yet.</div>
              )}
            </div>

            {activeElection.status !== "Completed" ? (
              <div className="p-6 border-t border-slate-100 bg-slate-50">
                <h3 className="text-sm font-bold text-slate-800 mb-3">Add Candidate</h3>
                <form onSubmit={handleAddCandidate} noValidate className="flex flex-col sm:flex-row gap-3">
                  <select name="studentId" value={candidateForm.studentId} onChange={(e) => setCandidateForm({ ...candidateForm, studentId: e.target.value })} className={`${inputCls} flex-1`}>
                    <option value="">-- Choose student --</option>
                    {students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.admissionNumber}{s.className ? `, ${s.className}` : ""})</option>)}
                  </select>
                  <input name="role" list="leadership-position-titles" type="text" placeholder="Position (e.g. Head Girl)" value={candidateForm.role}
                    onChange={(e) => setCandidateForm({ ...candidateForm, role: e.target.value })} className={`${inputCls} flex-1`} />
                  <datalist id="leadership-position-titles">{positionTitles.map((t) => <option key={t} value={t} />)}</datalist>
                  <button type="submit" disabled={busy} className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-sm font-bold rounded-xl transition-colors whitespace-nowrap disabled:opacity-50">{busy ? "Saving..." : "Add"}</button>
                </form>
              </div>
            ) : (
              <div className="p-4 border-t border-slate-100 bg-slate-50 text-xs text-slate-500">This election is closed. Use &quot;Publish Winners&quot; on the card to assign winners to their positions.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
