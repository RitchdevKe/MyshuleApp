"use client";

import React, { useState } from "react";
import { BookOpen, Target, Clock, ArrowRight, Sparkles, Book, Plus, Filter, Search, Edit, Trash2, X } from "lucide-react";
import { createSubject, updateSubject, deleteSubject } from "@/app/actions/subjects";
import { useRouter } from "next/navigation";

interface Subject {
  id: string;
  name: string;
  code: string;
  isCoreSubject: boolean;
  tenantId: string;
  _count?: { competencies?: number; timetableSlots?: number; allocations?: number; lessonPlans?: number };
}

type Kind = "ALL" | "CORE" | "ELECTIVE";

export default function LearningAreasClient({ subjects }: { subjects: Subject[] }) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [kind, setKind] = useState<Kind>("ALL");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [formData, setFormData] = useState({ name: "", code: "", isCoreSubject: true });
  const [isLoading, setIsLoading] = useState(false);

  const colors = [
    { color: "from-indigo-500 to-indigo-600", text: "text-indigo-600", bg: "bg-indigo-50", border: "border-indigo-100" },
    { color: "from-emerald-500 to-emerald-600", text: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100" },
    { color: "from-rose-500 to-rose-600", text: "text-rose-600", bg: "bg-rose-50", border: "border-rose-100" },
    { color: "from-amber-500 to-amber-600", text: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100" },
    { color: "from-teal-500 to-teal-600", text: "text-teal-600", bg: "bg-teal-50", border: "border-teal-100" },
    { color: "from-violet-500 to-violet-600", text: "text-violet-600", bg: "bg-violet-50", border: "border-violet-100" }
  ];

  const q = searchTerm.trim().toLowerCase();
  const mappedSubjects = subjects
    .map((sub, i) => ({
      ...sub,
      lessons: sub._count?.timetableSlots ?? 0,
      competencies: sub._count?.competencies ?? 0,
      teachers: sub._count?.allocations ?? 0,
      plans: sub._count?.lessonPlans ?? 0,
      ...colors[i % colors.length],
    }))
    .filter(sub => kind === "ALL" || (kind === "CORE" ? sub.isCoreSubject : !sub.isCoreSubject))
    .filter(sub => !q || sub.name.toLowerCase().includes(q) || sub.code.toLowerCase().includes(q));

  const totalLessons = subjects.reduce((sum, s) => sum + (s._count?.timetableSlots ?? 0), 0);
  const totalCompetencies = subjects.reduce((sum, s) => sum + (s._count?.competencies ?? 0), 0);
  const coreCount = subjects.filter(s => s.isCoreSubject).length;

  const handleOpenModal = (subject?: Subject) => {
    setFormError(null);
    if (subject) {
      setEditingSubject(subject);
      setFormData({ name: subject.name, code: subject.code, isCoreSubject: subject.isCoreSubject });
    } else {
      setEditingSubject(null);
      setFormData({ name: "", code: "", isCoreSubject: true });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingSubject(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setFormError(null);
    try {
      const res = editingSubject
        ? await updateSubject(editingSubject.id, formData)
        : await createSubject(formData);
      if (!res.success) {
        setFormError(res.error || "Could not save the learning area.");
        return;
      }
      setNotice(editingSubject ? `${formData.name.trim()} updated.` : `${formData.name.trim()} added.`);
      setError(null);
      handleCloseModal();
      router.refresh();
    } catch (err) {
      console.error(err);
      setFormError("Could not save the learning area. Check your connection and try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async (area: Subject) => {
    if (!confirm(`Delete the learning area "${area.name}"?`)) return;
    setIsDeleting(area.id);
    setNotice(null);
    try {
      const res = await deleteSubject(area.id);
      if (!res.success) {
        setError(res.error || "Could not delete the learning area.");
        return;
      }
      setError(null);
      setNotice(`${area.name} deleted.`);
      router.refresh();
    } catch (err) {
      console.error(err);
      setError("Could not delete the learning area. Check your connection and try again.");
    } finally {
      setIsDeleting(null);
    }
  };

  const kindButton = (k: Kind, label: string) => (
    <button
      key={k}
      type="button"
      onClick={() => setKind(k)}
      aria-pressed={kind === k}
      className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${kind === k ? "bg-primary-900 text-white shadow-md shadow-primary-900/20" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-6">

      {/* Toolbar */}
      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-2 flex-wrap">
          {kindButton("ALL", `All (${subjects.length})`)}
          {kindButton("CORE", `Core (${coreCount})`)}
          {kindButton("ELECTIVE", `Elective (${subjects.length - coreCount})`)}
        </div>
        
        <div className="flex gap-2">
          <div className="relative hidden sm:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input 
              type="text" 
              placeholder="Search learning areas..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 pr-4 py-2 text-xs font-bold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all w-56 placeholder-slate-400"
            />
          </div>
          <button
            onClick={() => handleOpenModal()}
            className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md shadow-primary-900/20 hover:-translate-y-0.5 transition-all"
          >
            <Plus className="w-4 h-4" /> Add Area
          </button>
        </div>
      </div>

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

      {/* Hero Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        
        <div className="bg-gradient-to-br from-primary-900 to-primary-950 p-6 rounded-3xl border border-primary-800 shadow-lg text-white relative overflow-hidden group">
          <div className="absolute top-0 right-0 -mt-4 -mr-4 w-32 h-32 bg-secondary-500/20 rounded-full blur-2xl group-hover:scale-150 transition-transform duration-700"></div>
          <div className="flex justify-between items-start mb-4 relative z-10">
            <div className="p-3 bg-white/10 rounded-2xl backdrop-blur-md">
              <BookOpen className="w-6 h-6 text-white" />
            </div>
            <span className="flex items-center gap-1 text-xs font-black text-white/90 bg-white/10 px-2.5 py-1.5 rounded-lg border border-white/20">
              <Sparkles className="w-3.5 h-3.5" /> CBC Aligned
            </span>
          </div>
          <p className="text-white/60 font-bold text-sm mb-1 relative z-10">Total Learning Areas</p>
          <h3 className="text-4xl font-black tracking-tight relative z-10">{subjects.length}</h3>
        </div>

        <div className="bg-white/60 backdrop-blur-xl p-6 rounded-3xl border border-white/80 shadow-lg relative overflow-hidden flex flex-col justify-between">
          <div className="flex justify-between items-start mb-4">
            <div className="p-3 bg-secondary-50 border border-secondary-100 text-secondary-600 rounded-2xl shadow-sm">
              <Target className="w-6 h-6" />
            </div>
          </div>
          <div>
            <p className="text-sm font-bold text-slate-500 mb-1">Total Competencies</p>
            <h3 className="text-4xl font-black text-slate-800 tracking-tight">{totalCompetencies}</h3>
          </div>
        </div>

        <div className="bg-white/60 backdrop-blur-xl p-6 rounded-3xl border border-white/80 shadow-lg relative overflow-hidden flex flex-col justify-between">
          <div className="flex justify-between items-start mb-4">
            <div className="p-3 bg-primary-50 border border-primary-100 text-primary-600 rounded-2xl shadow-sm">
              <Clock className="w-6 h-6" />
            </div>
          </div>
          <div>
            <p className="text-sm font-bold text-slate-500 mb-1">Weekly Lessons (active term timetable)</p>
            <h3 className="text-4xl font-black text-slate-800 tracking-tight">{totalLessons}</h3>
          </div>
        </div>

      </div>

      {/* Grid */}
      <div>
        <div className="flex items-center justify-between mb-4 px-2">
          <h2 className="text-xl font-black text-slate-800 tracking-tight">Learning Areas</h2>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {mappedSubjects.map((area) => (
            <div key={area.id} className="bg-white/60 backdrop-blur-xl rounded-3xl border border-white/80 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 p-6 group overflow-hidden relative flex flex-col h-full">
              
              <div className="absolute top-4 right-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                <button
                  onClick={() => handleOpenModal(area)}
                  aria-label={`Edit ${area.name}`}
                  className="p-1.5 bg-white text-slate-600 hover:text-primary-600 rounded-lg shadow-sm border border-slate-100 transition-colors"
                >
                  <Edit className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => handleDelete(area)}
                  aria-label={`Delete ${area.name}`}
                  disabled={isDeleting === area.id}
                  className="p-1.5 bg-white text-slate-600 hover:text-red-600 rounded-lg shadow-sm border border-slate-100 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-start justify-between mb-5 relative z-10">
                <div className={`p-3 rounded-2xl bg-gradient-to-br ${area.color} text-white shadow-md group-hover:scale-110 transition-transform duration-300`}>
                  <Book className="w-5 h-5" />
                </div>
                <span className={`px-2.5 py-1 text-[10px] font-black rounded-lg border ${area.bg} ${area.text} ${area.border} uppercase tracking-wider`}>
                  {area.code}
                </span>
              </div>
              
              <h3 className="font-black text-slate-800 text-lg mb-1 relative z-10 leading-tight">{area.name}</h3>
              <p className="text-xs font-bold text-slate-500 mb-4">{area.isCoreSubject ? 'Core Subject' : 'Elective Subject'}</p>

              <div className="mt-auto relative z-10">
                <div className="grid grid-cols-2 gap-2 text-xs font-bold text-slate-600">
                  <div className="flex items-center gap-2 bg-white/50 px-3 py-2 rounded-xl border border-slate-100">
                    <Clock className="w-3.5 h-3.5 text-slate-400" /> {area.lessons} lessons/wk
                  </div>
                  <div className="flex items-center gap-2 bg-white/50 px-3 py-2 rounded-xl border border-slate-100">
                    <Target className="w-3.5 h-3.5 text-slate-400" /> {area.competencies} competencies
                  </div>
                  <div className="flex items-center gap-2 bg-white/50 px-3 py-2 rounded-xl border border-slate-100">
                    <BookOpen className="w-3.5 h-3.5 text-slate-400" /> {area.teachers} teacher allocations
                  </div>
                  <div className="flex items-center gap-2 bg-white/50 px-3 py-2 rounded-xl border border-slate-100">
                    <Book className="w-3.5 h-3.5 text-slate-400" /> {area.plans} lesson plans
                  </div>
                </div>
              </div>

            </div>
          ))}

          {mappedSubjects.length === 0 && (
             <div className="col-span-full py-12 text-center bg-white/60 backdrop-blur-xl rounded-3xl border border-white/80 shadow-sm">
                <Book className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                <h3 className="text-lg font-black text-slate-800 mb-2">No learning areas found</h3>
                <p className="text-sm font-medium text-slate-500 mb-4">Get started by creating your first learning area.</p>
                <button 
                  onClick={() => handleOpenModal()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md shadow-primary-900/20 transition-all"
                >
                  <Plus className="w-4 h-4" /> Add Area
                </button>
             </div>
          )}
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="text-lg font-black text-slate-800">
                {editingSubject ? "Edit Learning Area" : "Add Learning Area"}
              </h3>
              <button 
                onClick={handleCloseModal}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Area Name</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Mathematics Activities"
                  className="w-full px-3 py-2 text-sm font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Code</label>
                <input
                  type="text"
                  required
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                  placeholder="e.g. MATH-4"
                  className="w-full px-3 py-2 text-sm font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 uppercase"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="isCore"
                  checked={formData.isCoreSubject}
                  onChange={(e) => setFormData({ ...formData, isCoreSubject: e.target.checked })}
                  className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                />
                <label htmlFor="isCore" className="text-sm font-bold text-slate-700">
                  Is Core Subject
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 mt-6 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md disabled:opacity-50 transition-all"
                >
                  {isLoading ? "Saving..." : "Save Learning Area"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
