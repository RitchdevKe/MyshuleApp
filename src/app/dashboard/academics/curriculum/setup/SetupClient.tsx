"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Plus, Sparkles, Settings, FileSignature, CheckCircle2, AlertTriangle, Trash2, X, Edit } from "lucide-react";
import { createExam, updateExam, deleteExam } from "@/app/actions/curriculum";

const CATEGORIES = ["Main Exam", "CAT", "Quiz", "Mock"];
const PAGE_SIZE = 15;
type Status = "Upcoming" | "Active" | "Completed";

const toDay = (d: string | Date) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

export default function SetupClient({ initialExams, academicTerms }: { initialExams: any[]; academicTerms: any[] }) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | Status>("ALL");
  const [page, setPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const activeTerm = academicTerms.find((t) => t.isActiveTerm);
  const blank = { name: "", academicTermId: activeTerm?.id || "", startDate: "", endDate: "", category: "Main Exam" };
  const [formData, setFormData] = useState(blank);

  const today = toDay(new Date());
  const getStatus = (startDate: string, endDate: string): Status => {
    if (today < toDay(startDate)) return "Upcoming";
    if (today > toDay(endDate)) return "Completed";
    return "Active";
  };

  const processedData = initialExams.map((exam) => ({
    id: exam.id,
    name: exam.name,
    category: exam.category || "Main Exam",
    academicTermId: exam.academicTermId,
    term: exam.academicTerm?.name || "Unknown term",
    status: getStatus(exam.startDate, exam.endDate),
    startDate: exam.startDate,
    endDate: exam.endDate,
    marks: exam._count?.examResults ?? 0,
  }));

  const q = searchTerm.trim().toLowerCase();
  const filteredData = processedData.filter(
    (item) =>
      (statusFilter === "ALL" || item.status === statusFilter) &&
      (!q || item.name.toLowerCase().includes(q) || item.term.toLowerCase().includes(q) || item.category.toLowerCase().includes(q))
  );
  const pageCount = Math.max(1, Math.ceil(filteredData.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filteredData.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const stats = {
    total: processedData.length,
    active: processedData.filter((e) => e.status === "Active").length,
    upcoming: processedData.filter((e) => e.status === "Upcoming").length,
    completed: processedData.filter((e) => e.status === "Completed").length,
  };

  const openCreate = () => {
    setEditingId(null);
    setFormData(blank);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEdit = (row: (typeof processedData)[number]) => {
    setEditingId(row.id);
    setFormData({
      name: row.name,
      academicTermId: row.academicTermId,
      startDate: toDay(row.startDate),
      endDate: toDay(row.endDate),
      category: row.category,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFormError(null);
    try {
      const res = editingId ? await updateExam(editingId, formData) : await createExam(formData);
      if (!res.success) {
        setFormError(res.error || "Could not save the exam.");
        return;
      }
      setError(null);
      setNotice(`${formData.name.trim()} ${editingId ? "updated" : "created"}.`);
      setIsModalOpen(false);
      router.refresh();
    } catch (err) {
      console.error(err);
      setFormError("Could not save the exam. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (row: (typeof processedData)[number]) => {
    if (!confirm(`Delete the exam "${row.name}"?`)) return;
    setBusyId(row.id);
    setNotice(null);
    try {
      const res = await deleteExam(row.id);
      if (!res.success) {
        setError(res.error || "Could not delete the exam.");
        return;
      }
      setError(null);
      setNotice(`${row.name} deleted.`);
      router.refresh();
    } catch (err) {
      console.error(err);
      setError("Could not delete the exam. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  };

  const selectedTerm = academicTerms.find((t) => t.id === formData.academicTermId);

  return (
    <div className="space-y-4 relative">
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
          { label: "Total Assessments", value: stats.total, icon: FileSignature, color: "from-primary-600 to-primary-800" },
          { label: "Active Now", value: stats.active, icon: CheckCircle2, color: "from-emerald-500 to-teal-600" },
          { label: "Upcoming", value: stats.upcoming, icon: AlertTriangle, color: "from-amber-500 to-orange-500" },
          { label: "Completed", value: stats.completed, icon: Settings, color: "from-blue-500 to-indigo-600" },
        ].map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className={`bg-gradient-to-br ${c.color} rounded-2xl p-4 text-white shadow-md flex items-center gap-3 relative overflow-hidden group`}>
              <div className="absolute top-0 right-0 -mt-2 -mr-2 w-16 h-16 bg-white/10 rounded-full blur-xl group-hover:scale-150 transition-transform duration-700"></div>
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0 relative z-10">
                <Icon className="w-5 h-5 text-white" />
              </div>
              <div className="relative z-10">
                <p className="text-2xl font-black leading-tight">{c.value}</p>
                <p className="text-xs font-bold text-white/80">{c.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Table Card */}
      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[500px]">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search exams..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400 transition-all w-64 placeholder:text-slate-400"
              />
            </div>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value as any); setPage(1); }}
              className="px-3 py-2 text-sm font-bold text-slate-600 bg-white border border-slate-200 rounded-xl shadow-sm"
            >
              <option value="ALL">All statuses</option>
              <option value="Active">Active</option>
              <option value="Upcoming">Upcoming</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md shadow-primary-900/20 hover:-translate-y-0.5 transition-all"
          >
            <Plus className="w-4 h-4" /> Create Exam
          </button>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
              <tr>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Exam Name</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Term</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Dates</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Marks</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">Status</th>
                <th className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.map((row) => {
                const isActive = row.status === "Active";
                return (
                  <tr key={row.id} className="hover:bg-primary-50/40 border-l-4 border-transparent hover:border-l-secondary-500 transition-all group">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border bg-slate-50 text-slate-600 border-slate-200">
                          <Settings className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="font-bold text-slate-800">{row.name}</p>
                          <span className="text-[10px] font-black text-primary-700 bg-primary-50 px-1.5 py-0.5 rounded">{row.category}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 font-bold text-slate-600">{row.term}</td>
                    <td className="px-5 py-4 text-slate-600 font-semibold whitespace-nowrap">
                      {new Date(row.startDate).toLocaleDateString()} – {new Date(row.endDate).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-4 font-bold text-slate-600">{row.marks}</td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-black border ${
                        isActive ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                        row.status === "Completed" ? "bg-slate-50 text-slate-600 border-slate-200" :
                        "bg-blue-50 text-blue-700 border-blue-200"
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-emerald-500" : row.status === "Completed" ? "bg-slate-400" : "bg-blue-500"}`}></span>
                        {row.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openEdit(row)}
                          aria-label={`Edit ${row.name}`}
                          className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(row)}
                          disabled={busyId === row.id}
                          aria-label={`Delete ${row.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                        >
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
              <Sparkles className="w-12 h-12 mb-3 opacity-20" />
              <p className="font-bold text-lg text-slate-500">No exams found</p>
              <p className="text-sm font-medium mt-1">{processedData.length ? "Try adjusting your search or filter." : "Create the first exam for this term."}</p>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60 mt-auto">
          <span className="font-bold">
            Showing <span className="text-primary-900">{pageRows.length}</span> of {filteredData.length} · Page {currentPage} of {pageCount}
          </span>
          <div className="flex gap-1">
            <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold hover:bg-slate-50 disabled:opacity-40 transition-colors shadow-sm">Prev</button>
            <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold hover:bg-slate-50 disabled:opacity-40 transition-colors shadow-sm">Next</button>
          </div>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h2 className="text-lg font-black text-slate-800">{editingId ? "Edit Exam" : "Create New Exam"}</h2>
              <button onClick={() => setIsModalOpen(false)} aria-label="Close" className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {formError && (
                <div role="alert" className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">{formError}</div>
              )}
              <div>
                <label htmlFor="exam-name" className="block text-sm font-bold text-slate-700 mb-1">Exam Name</label>
                <input
                  id="exam-name"
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="e.g. Mid Term 1"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="exam-term" className="block text-sm font-bold text-slate-700 mb-1">Academic Term</label>
                  <select
                    id="exam-term"
                    required
                    value={formData.academicTermId}
                    onChange={(e) => setFormData({ ...formData, academicTermId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">Select term...</option>
                    {academicTerms.map((term) => (
                      <option key={term.id} value={term.id}>{term.name}{term.isActiveTerm ? " (active)" : ""}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="exam-category" className="block text-sm font-bold text-slate-700 mb-1">Category</label>
                  <select
                    id="exam-category"
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="exam-start" className="block text-sm font-bold text-slate-700 mb-1">Start Date</label>
                  <input
                    id="exam-start"
                    type="date"
                    required
                    min={selectedTerm ? toDay(selectedTerm.startDate) : undefined}
                    max={selectedTerm ? toDay(selectedTerm.endDate) : undefined}
                    value={formData.startDate}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label htmlFor="exam-end" className="block text-sm font-bold text-slate-700 mb-1">End Date</label>
                  <input
                    id="exam-end"
                    type="date"
                    required
                    min={formData.startDate || (selectedTerm ? toDay(selectedTerm.startDate) : undefined)}
                    max={selectedTerm ? toDay(selectedTerm.endDate) : undefined}
                    value={formData.endDate}
                    onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              {selectedTerm && (
                <p className="text-xs font-semibold text-slate-500">
                  {selectedTerm.name} runs {toDay(selectedTerm.startDate)} to {toDay(selectedTerm.endDate)}.
                </p>
              )}

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100 mt-6">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="px-4 py-2 text-sm font-black text-white bg-primary-600 hover:bg-primary-700 rounded-xl shadow-md disabled:opacity-50 transition-colors">
                  {isSubmitting ? "Saving..." : editingId ? "Save Changes" : "Create Exam"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
