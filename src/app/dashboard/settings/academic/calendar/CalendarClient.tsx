"use client";

import React, { useState, useTransition } from "react";
import { Calendar, Plus, CheckCircle2, ChevronRight, X, CalendarDays, Loader2, Pencil, Trash2 } from "lucide-react";
import {
  createAcademicYear,
  createAcademicTerm,
  setActiveAcademicYear,
  setActiveAcademicTerm,
  updateAcademicYear,
  updateAcademicTerm,
  deleteAcademicYear,
  deleteAcademicTerm,
} from "@/app/actions/academic";

const toInputDate = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
import { useRouter } from "next/navigation";

type Term = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isActiveTerm: boolean;
};

type Year = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isActiveYear: boolean;
  terms: Term[];
};

export default function CalendarClient({ initialYears }: { initialYears: Year[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [expandedYears, setExpandedYears] = useState<Record<string, boolean>>({});

  // Modal states
  const [showYearModal, setShowYearModal] = useState(false);
  const [editingYear, setEditingYear] = useState<Year | null>(null);
  const [showTermModal, setShowTermModal] = useState<{ isOpen: boolean; yearId: string | null; term?: Term | null }>({
    isOpen: false,
    yearId: null,
    term: null,
  });
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3000);
  };

  const openYearModal = (year: Year | null) => {
    setEditingYear(year);
    setFormError("");
    setShowYearModal(true);
  };

  const openTermModal = (yearId: string, term: Term | null) => {
    setFormError("");
    setShowTermModal({ isOpen: true, yearId, term });
  };

  const toggleYear = (id: string) => {
    setExpandedYears(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCreateYear = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const name = formData.get("name") as string;
    const startDate = new Date(formData.get("startDate") as string);
    const endDate = new Date(formData.get("endDate") as string);

    setFormError("");
    startTransition(async () => {
      const res = editingYear
        ? await updateAcademicYear(editingYear.id, { name, startDate, endDate })
        : await createAcademicYear({ name, startDate, endDate });
      if (!res?.success) {
        setFormError((res as any)?.error || "Failed to save academic year");
        return;
      }
      setShowYearModal(false);
      setEditingYear(null);
      router.refresh();
      flash(editingYear ? "Academic year updated." : "Academic year created.");
    });
  };

  const handleCreateTerm = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!showTermModal.yearId) return;

    const formData = new FormData(e.currentTarget);
    const name = formData.get("name") as string;
    const startDate = new Date(formData.get("startDate") as string);
    const endDate = new Date(formData.get("endDate") as string);

    setFormError("");
    const editingTerm = showTermModal.term;
    startTransition(async () => {
      const res = editingTerm
        ? await updateAcademicTerm(editingTerm.id, { name, startDate, endDate })
        : await createAcademicTerm({
            academicYearId: showTermModal.yearId as string,
            name,
            startDate,
            endDate,
          });
      if (!res?.success) {
        setFormError((res as any)?.error || "Failed to save term");
        return;
      }
      setShowTermModal({ isOpen: false, yearId: null, term: null });
      router.refresh();
      flash(editingTerm ? "Term updated." : "Term created.");
    });
  };

  const runAction = (fn: () => Promise<any>, successMsg: string) => {
    startTransition(async () => {
      const res = await fn();
      if (!res?.success) {
        alert(res?.error || "Action failed");
        return;
      }
      router.refresh();
      flash(successMsg);
    });
  };

  const handleSetActiveYear = (id: string) => runAction(() => setActiveAcademicYear(id), "Active year updated.");
  const handleSetActiveTerm = (id: string) => runAction(() => setActiveAcademicTerm(id), "Active term updated.");
  const handleDeleteYear = (year: Year) => {
    if (!confirm(`Delete academic year ${year.name}? This cannot be undone.`)) return;
    runAction(() => deleteAcademicYear(year.id), "Academic year deleted.");
  };
  const handleDeleteTerm = (term: Term) => {
    if (!confirm(`Delete ${term.name}? This cannot be undone.`)) return;
    runAction(() => deleteAcademicTerm(term.id), "Term deleted.");
  };

  return (
    <div className="p-6 md:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-black text-slate-800">Academic Calendar</h3>
            <p className="text-sm font-medium text-slate-500">Manage academic years, terms, and active periods.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
        {notice && <span className="text-sm font-bold text-emerald-600">{notice}</span>}
        <button
          onClick={() => openYearModal(null)}
          className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-700 transition-colors"
        >
          <Plus className="w-4 h-4" /> Add Academic Year
        </button>
        </div>
      </div>

      <div className="space-y-4">
        {initialYears.map((year) => (
          <div key={year.id} className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden transition-all">
            <div className={`p-5 flex items-center justify-between cursor-pointer hover:bg-slate-50 transition-colors ${year.isActiveYear ? 'bg-sky-50/30' : ''}`} onClick={() => toggleYear(year.id)}>
              <div className="flex items-center gap-4">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${year.isActiveYear ? 'bg-sky-100 text-sky-600' : 'bg-slate-100 text-slate-400'}`}>
                  <CalendarDays className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-lg font-bold text-slate-800">{year.name}</h4>
                    {year.isActiveYear && (
                      <span className="flex items-center gap-1 bg-sky-100 text-sky-700 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider">
                        <CheckCircle2 className="w-3 h-3" /> Active Year
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-slate-500">
                    {new Date(year.startDate).toLocaleDateString()} - {new Date(year.endDate).toLocaleDateString()}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {!year.isActiveYear && (
                  <button
                    onClick={(e) => { e.stopPropagation(); handleSetActiveYear(year.id); }}
                    className="px-3 py-1.5 bg-white border border-slate-200 text-slate-600 rounded-lg text-xs font-bold hover:bg-sky-50 hover:text-sky-600 hover:border-sky-200 transition-colors shadow-sm"
                    disabled={isPending}
                  >
                    Set Active
                  </button>
                )}
                <button
                  onClick={(e) => { e.stopPropagation(); openYearModal(year); }}
                  disabled={isPending}
                  aria-label={`Edit ${year.name}`}
                  className="p-1.5 text-slate-400 hover:text-sky-600 transition-colors disabled:opacity-50"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); handleDeleteYear(year); }}
                  disabled={isPending}
                  aria-label={`Delete ${year.name}`}
                  className="p-1.5 text-slate-400 hover:text-red-500 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <ChevronRight className={`w-5 h-5 text-slate-400 transition-transform ${expandedYears[year.id] ? 'rotate-90' : ''}`} />
              </div>
            </div>

            {expandedYears[year.id] && (
              <div className="border-t border-slate-100 bg-slate-50/50 p-5">
                <div className="flex items-center justify-between mb-4">
                  <h5 className="font-bold text-slate-700 text-sm">Terms in {year.name}</h5>
                  <button
                    onClick={() => openTermModal(year.id, null)}
                    className="flex items-center gap-1.5 text-sky-600 text-sm font-bold hover:text-sky-700 transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Add Term
                  </button>
                </div>
                
                {year.terms.length === 0 ? (
                  <div className="text-center py-6 bg-white rounded-xl border border-dashed border-slate-200">
                    <p className="text-sm font-medium text-slate-400">No terms configured for this year.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {year.terms.map((term) => (
                      <div key={term.id} className={`bg-white p-4 rounded-xl border ${term.isActiveTerm ? 'border-sky-300 shadow-sm' : 'border-slate-200'} relative group`}>
                        <div className="flex justify-between items-start mb-2">
                          <h6 className="font-bold text-slate-800">{term.name}</h6>
                          <div className="flex items-center gap-1">
                            {term.isActiveTerm && (
                              <span className="text-sky-600 bg-sky-50 px-1.5 py-0.5 rounded text-[10px] font-black uppercase">Active</span>
                            )}
                            <button
                              onClick={() => openTermModal(year.id, term)}
                              disabled={isPending}
                              aria-label={`Edit ${term.name}`}
                              className="p-1 text-slate-400 hover:text-sky-600 transition-colors disabled:opacity-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteTerm(term)}
                              disabled={isPending}
                              aria-label={`Delete ${term.name}`}
                              className="p-1 text-slate-400 hover:text-red-500 transition-colors disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs font-medium text-slate-500 mb-4">
                          {new Date(term.startDate).toLocaleDateString()} - {new Date(term.endDate).toLocaleDateString()}
                        </p>
                        {!term.isActiveTerm && (
                          <button
                            onClick={() => handleSetActiveTerm(term.id)}
                            className="w-full py-1.5 bg-slate-50 text-slate-600 rounded-lg text-xs font-bold hover:bg-sky-50 hover:text-sky-600 transition-colors"
                            disabled={isPending}
                          >
                            Set Active Term
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {initialYears.length === 0 && (
          <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-200">
            <div className="w-12 h-12 bg-slate-50 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3">
              <Calendar className="w-6 h-6" />
            </div>
            <h4 className="text-slate-700 font-bold mb-1">No Academic Years</h4>
            <p className="text-sm text-slate-500 mb-4">Get started by creating your first academic year.</p>
            <button
              onClick={() => openYearModal(null)}
              className="inline-flex items-center gap-2 bg-sky-100 text-sky-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-sky-200 transition-colors"
            >
              <Plus className="w-4 h-4" /> Create Year
            </button>
          </div>
        )}
      </div>

      {/* Add Year Modal */}
      {showYearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h3 className="font-black text-lg text-slate-800">{editingYear ? "Edit Academic Year" : "Add Academic Year"}</h3>
              <button onClick={() => { setShowYearModal(false); setEditingYear(null); }} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateYear} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Year Name</label>
                <input required name="name" type="text" defaultValue={editingYear?.name || ""} placeholder="e.g. 2024-2025" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Start Date</label>
                  <input required name="startDate" type="date" defaultValue={editingYear ? toInputDate(editingYear.startDate) : ""} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">End Date</label>
                  <input required name="endDate" type="date" defaultValue={editingYear ? toInputDate(editingYear.endDate) : ""} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20" />
                </div>
              </div>
              {formError && <p className="text-sm font-bold text-red-600">{formError}</p>}
              <div className="pt-2">
                <button type="submit" disabled={isPending} className="w-full bg-slate-800 text-white rounded-xl py-2.5 font-bold text-sm shadow-sm hover:bg-slate-700 transition-colors flex items-center justify-center gap-2">
                  {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  {editingYear ? "Save Changes" : "Create Year"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Term Modal */}
      {showTermModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h3 className="font-black text-lg text-slate-800">{showTermModal.term ? "Edit Term" : "Add Term"}</h3>
              <button onClick={() => setShowTermModal({ isOpen: false, yearId: null, term: null })} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateTerm} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Term Name</label>
                <input required name="name" type="text" defaultValue={showTermModal.term?.name || ""} placeholder="e.g. Term 1" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Start Date</label>
                  <input required name="startDate" type="date" defaultValue={showTermModal.term ? toInputDate(showTermModal.term.startDate) : ""} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">End Date</label>
                  <input required name="endDate" type="date" defaultValue={showTermModal.term ? toInputDate(showTermModal.term.endDate) : ""} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20" />
                </div>
              </div>
              {formError && <p className="text-sm font-bold text-red-600">{formError}</p>}
              <div className="pt-2">
                <button type="submit" disabled={isPending} className="w-full bg-slate-800 text-white rounded-xl py-2.5 font-bold text-sm shadow-sm hover:bg-slate-700 transition-colors flex items-center justify-center gap-2">
                  {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  {showTermModal.term ? "Save Changes" : "Create Term"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
