"use client";

import React, { useState } from "react";
import { Search, Plus, Layers, CheckCircle2, BookOpen, Edit, Trash2, X, Users } from "lucide-react";
import { createSubject, updateSubject, deleteSubject } from "@/app/actions/subjects";
import { useRouter } from "next/navigation";

type Subject = {
  id: string;
  name: string;
  code: string;
  isCoreSubject: boolean;
  _count?: { examResults?: number; allocations?: number; timetableSlots?: number };
};

const PAGE_SIZE = 15;

export default function SubjectsClient({ initialSubjects }: { initialSubjects: Subject[] }) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    code: "",
    isCoreSubject: true,
  });

  const q = searchTerm.trim().toLowerCase();
  const filteredData = initialSubjects.filter(item =>
    !q || item.name.toLowerCase().includes(q) || item.code.toLowerCase().includes(q)
  );
  const pageCount = Math.max(1, Math.ceil(filteredData.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filteredData.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const totalAllocations = initialSubjects.reduce((n, s) => n + (s._count?.allocations ?? 0), 0);

  const handleOpenModal = (subject?: Subject) => {
    setFormError(null);
    if (subject) {
      setEditingSubject(subject);
      setFormData({
        name: subject.name,
        code: subject.code,
        isCoreSubject: subject.isCoreSubject,
      });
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
    setIsSaving(true);
    setFormError(null);
    try {
      const res = editingSubject
        ? await updateSubject(editingSubject.id, formData)
        : await createSubject(formData);
      if (!res.success) {
        setFormError(res.error || "Could not save the subject.");
        return;
      }
      setError(null);
      setNotice(`${formData.name.trim()} ${editingSubject ? "updated" : "added"}.`);
      handleCloseModal();
      router.refresh();
    } catch (err) {
      console.error("Failed to save subject:", err);
      setFormError("Could not save the subject. Check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (row: Subject) => {
    if (!confirm(`Delete the subject "${row.name}"?`)) return;
    setIsDeleting(row.id);
    setNotice(null);
    try {
      const res = await deleteSubject(row.id);
      if (!res.success) {
        setError(res.error || "Could not delete the subject.");
        return;
      }
      setError(null);
      setNotice(`${row.name} deleted.`);
      router.refresh();
    } catch (err) {
      console.error("Failed to delete subject:", err);
      setError("Could not delete the subject. Check your connection and try again.");
    } finally {
      setIsDeleting(null);
    }
  };

  return (
    <div className="space-y-4">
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
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Subjects",   value: initialSubjects.length,  icon: BookOpen,      color: "from-primary-600 to-primary-800" },
          { label: "Core Subjects",    value: initialSubjects.filter(s => s.isCoreSubject).length,  icon: CheckCircle2,  color: "from-emerald-500 to-teal-600" },
          { label: "Elective Subjects",value: initialSubjects.filter(s => !s.isCoreSubject).length,   icon: Layers, color: "from-amber-500 to-orange-500" },
          { label: "Teacher Allocations", value: totalAllocations, icon: Users, color: "from-indigo-500 to-violet-600" },
        ].map(c => {
          const Icon = c.icon;
          return (
            <div key={c.label} className={`bg-gradient-to-br ${c.color} rounded-2xl p-4 text-white shadow-md flex items-center gap-3`}>
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0">
                <Icon className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-2xl font-black leading-tight">{c.value}</p>
                <p className="text-xs font-bold text-white/80">{c.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Table Card */}
      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[500px]">
        
        {/* Toolbar */}
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Search Subjects..." 
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
              className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400 transition-all w-64 placeholder:text-slate-400"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button 
              onClick={() => handleOpenModal()}
              className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md shadow-primary-900/20 hover:-translate-y-0.5 transition-all">
              <Plus className="w-4 h-4" /> Add Subject
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
              <tr>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Subject Details</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Type</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">In Use</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.map((row) => {
                const isCore = row.isCoreSubject;
                
                return (
                  <tr key={row.id} className="hover:bg-primary-50/40 border-l-4 border-transparent hover:border-l-secondary-500 transition-all group">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 bg-indigo-50 border-indigo-200 text-indigo-700`}>
                          <Layers className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="font-bold text-slate-800 text-sm">{row.name}</p>
                          <span className="text-[10px] font-black text-primary-700 bg-primary-50 px-1.5 py-0.5 rounded mt-0.5 inline-block">{row.code}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-black border ${
                        isCore ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 
                        'bg-amber-50 text-amber-600 border-amber-200'
                      }`}>
                        {isCore && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>}
                        {!isCore && <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>}
                        {isCore ? "Core Subject" : "Elective Subject"}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-xs font-bold text-slate-500">
                      {row._count?.allocations ?? 0} allocation(s) · {row._count?.examResults ?? 0} exam result(s)
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={() => handleOpenModal(row)}
                          aria-label={`Edit ${row.name}`}
                          className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => handleDelete(row)}
                          aria-label={`Delete ${row.name}`}
                          disabled={isDeleting === row.id}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          
          {filteredData.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Layers className="w-12 h-12 mb-3 opacity-20" />
              <p className="font-bold text-lg text-slate-500">No subjects found</p>
              <p className="text-sm font-medium mt-1">Try adjusting your search criteria</p>
            </div>
          )}
        </div>
        
        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60 mt-auto">
          <span className="font-bold">Showing <span className="text-primary-900">{pageRows.length}</span> of {filteredData.length} matching ({initialSubjects.length} total) · Page {currentPage} of {pageCount}</span>
          <div className="flex gap-1">
            <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold hover:bg-slate-50 disabled:opacity-40 transition-colors shadow-sm">Prev</button>
            <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold hover:bg-slate-50 disabled:opacity-40 transition-colors shadow-sm">Next</button>
          </div>
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="font-black text-lg text-slate-800">
                {editingSubject ? "Edit Subject" : "Add Subject"}
              </h3>
              <button onClick={handleCloseModal} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>
              )}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Subject Name</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="e.g. Mathematics"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Subject Code</label>
                <input
                  type="text"
                  required
                  value={formData.code}
                  onChange={e => setFormData({ ...formData, code: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="e.g. MAT"
                />
              </div>
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="checkbox"
                  id="isCore"
                  checked={formData.isCoreSubject}
                  onChange={e => setFormData({ ...formData, isCoreSubject: e.target.checked })}
                  className="w-4 h-4 text-primary-600 rounded border-slate-300 focus:ring-primary-500"
                />
                <label htmlFor="isCore" className="text-sm font-bold text-slate-700">
                  Is Core Subject?
                </label>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl transition-all disabled:opacity-50"
                >
                  {isSaving ? "Saving..." : "Save Subject"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}