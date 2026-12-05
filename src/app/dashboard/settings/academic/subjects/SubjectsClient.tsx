"use client";

import React, { useMemo, useState, useTransition } from "react";
import { BookOpen, Plus, Search, Trash2, Pencil } from "lucide-react";
import { createSubject, deleteSubject, updateSubject } from "@/app/actions/subjects";
import { useRouter } from "next/navigation";

export default function SubjectsClient({ subjects }: { subjects: any[] }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [isCoreSubject, setIsCoreSubject] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "core" | "elective">("all");

  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return subjects.filter((s) => {
      if (filter === "core" && !s.isCoreSubject) return false;
      if (filter === "elective" && s.isCoreSubject) return false;
      return !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
    });
  }, [subjects, query, filter]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3000);
  };

  const openModal = (subject: any | null) => {
    setEditing(subject);
    setName(subject?.name || "");
    setCode(subject?.code || "");
    setIsCoreSubject(subject ? !!subject.isCoreSubject : true);
    setError("");
    setShowModal(true);
  };

  const handleSave = () => {
    if (!name.trim() || !code.trim()) return;
    setError("");
    startTransition(async () => {
      const payload = { name, code, isCoreSubject };
      const res = editing ? await updateSubject(editing.id, payload) : await createSubject(payload);
      if (!res?.success) {
        setError((res as any)?.error || "Failed to save subject");
        return;
      }
      setShowModal(false);
      router.refresh();
      flash(editing ? "Subject updated." : "Subject added.");
    });
  };

  const handleDelete = (subject: any) => {
    if (!confirm(`Are you sure you want to delete ${subject.name}?`)) return;
    startTransition(async () => {
      const res = await deleteSubject(subject.id);
      if (!res?.success) {
        alert((res as any)?.error || "Failed to delete subject");
        return;
      }
      router.refresh();
      flash("Subject deleted.");
    });
  };

  return (
    <div className="p-6 md:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-black text-slate-800">Curriculum & Subjects</h3>
            <p className="text-sm font-medium text-slate-500">Manage subject offerings, codes, and core/elective rules.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {notice && <span className="text-sm font-bold text-emerald-600">{notice}</span>}
          <button
            onClick={() => openModal(null)}
            className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-700 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Subject
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or code..."
            className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-sm font-medium focus:outline-none focus:border-sky-500"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as any)}
          aria-label="Filter subjects"
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-600 focus:outline-none focus:border-sky-500"
        >
          <option value="all">All subjects ({subjects.length})</option>
          <option value="core">Core only</option>
          <option value="elective">Electives only</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((subject) => (
          <div key={subject.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm group">
            <div className="flex justify-between items-start mb-4">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-slate-50 text-slate-400">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-1 rounded text-[10px] font-black uppercase tracking-wider ${
                    subject.isCoreSubject ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {subject.isCoreSubject ? "Core" : "Elective"}
                </span>
                <button
                  onClick={() => openModal(subject)}
                  disabled={isPending}
                  aria-label={`Edit ${subject.name}`}
                  className="text-slate-300 hover:text-sky-600 transition-colors disabled:opacity-50"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(subject)}
                  disabled={isPending}
                  aria-label={`Delete ${subject.name}`}
                  className="text-slate-300 hover:text-red-500 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <h4 className="text-lg font-black text-slate-800 mb-1 group-hover:text-sky-700 transition-colors">{subject.name}</h4>

            <div className="flex items-center gap-3 mt-3">
              <div className="bg-slate-100 px-2 py-1 rounded text-xs font-bold text-slate-600">{subject.code}</div>
              {subject._count && (
                <span className="text-xs font-medium text-slate-400">
                  {subject._count.allocations} allocation(s) · {subject._count.examResults} result(s)
                </span>
              )}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full p-8 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 font-medium">
            {subjects.length === 0 ? "No subjects yet. Add your first subject." : "No subjects match your search."}
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-lg font-black text-slate-800">{editing ? "Edit Subject" : "Add New Subject"}</h3>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Subject Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mathematics"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:border-sky-500 focus:bg-white transition-all"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Subject Code</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. MAT101"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:border-sky-500 focus:bg-white transition-all uppercase"
                />
              </div>
              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="isCore"
                  checked={isCoreSubject}
                  onChange={(e) => setIsCoreSubject(e.target.checked)}
                  className="w-4 h-4 text-sky-600 border-slate-300 rounded focus:ring-sky-500"
                />
                <label htmlFor="isCore" className="text-sm font-bold text-slate-700">
                  This is a Core (Mandatory) Subject
                </label>
              </div>
              {error && <p className="text-sm font-bold text-red-600">{error}</p>}
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3 justify-end">
              <button onClick={() => setShowModal(false)} disabled={isPending} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl">
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={isPending || !name.trim() || !code.trim()}
                className="px-5 py-2.5 text-sm font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-sm disabled:opacity-50"
              >
                {isPending ? "Saving..." : editing ? "Save Changes" : "Add Subject"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
