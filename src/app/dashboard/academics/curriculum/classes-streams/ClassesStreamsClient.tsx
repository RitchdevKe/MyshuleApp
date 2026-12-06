"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Plus, Users, BookOpen, Layers, CheckCircle2, MoreHorizontal, Sparkles, Edit, Trash2, UserCheck } from "lucide-react";
import { createStream, updateStream, deleteStream, createClass, updateClass, deleteClass, setClassTeacher } from "@/app/actions/classes";

type Branch = { id: string; name: string };
type Teacher = { id: string; firstName: string; lastName: string; jobTitle?: string | null };
type Stream = {
  id: string;
  name: string;
  capacity: number;
  classId: string;
  classTeacher?: { id: string; firstName: string; lastName: string } | null;
  _count?: { enrollments: number };
};
type Class = { id: string; name: string; branchId: string; streams: Stream[]; _count?: { enrollments: number } };
type Props = { classes: Class[]; branches: Branch[]; teachers: Teacher[] };

const FILTERS = ["All streams", "No class teacher", "Near or over capacity"] as const;

export default function ClassesStreamsClient({ classes, branches, teachers }: Props) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All streams");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const flash = (m: string) => { setNotice(m); setTimeout(() => setNotice(""), 4000); };

  const [streamModalOpen, setStreamModalOpen] = useState(false);
  const [streamId, setStreamId] = useState<string | null>(null);
  const [streamName, setStreamName] = useState("");
  const [streamClassId, setStreamClassId] = useState("");
  const [streamCapacity, setStreamCapacity] = useState<number | "">("");
  const [streamTeacherId, setStreamTeacherId] = useState("");
  const [originalTeacherId, setOriginalTeacherId] = useState("");

  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editClassId, setEditClassId] = useState<string | null>(null);
  const [className, setClassName] = useState("");
  const [classBranchId, setClassBranchId] = useState("");

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const data = useMemo(() => classes.flatMap(c => {
    if (!c.streams?.length) {
      return [{ id: `class-${c.id}`, classId: c.id, grade: c.name, streamId: "", stream: "No streams yet", capacity: 0, enrolled: c._count?.enrollments || 0, teacher: "", teacherId: "" }];
    }
    return c.streams.map(s => ({
      id: `stream-${s.id}`,
      classId: c.id,
      streamId: s.id,
      grade: c.name,
      stream: s.name,
      capacity: s.capacity,
      enrolled: s._count?.enrollments || 0,
      teacher: s.classTeacher ? `${s.classTeacher.firstName} ${s.classTeacher.lastName}` : "",
      teacherId: s.classTeacher?.id || "",
    }));
  }), [classes]);

  const filteredData = data.filter(item => {
    const q = searchTerm.trim().toLowerCase();
    const matches = !q || [item.grade, item.stream, item.teacher].some(v => v.toLowerCase().includes(q));
    const f =
      filter === "All streams" ||
      (filter === "No class teacher" && item.streamId && !item.teacherId) ||
      (filter === "Near or over capacity" && item.capacity > 0 && item.enrolled / item.capacity >= 0.9);
    return matches && f;
  });

  const totalClasses = classes.length;
  const totalStudents = classes.reduce((sum, c) => sum + (c._count?.enrollments || 0), 0);
  const activeStreams = classes.reduce((sum, c) => sum + (c.streams?.length || 0), 0);
  const withTeacher = data.filter(d => d.teacherId).length;
  const avgClassSize = activeStreams > 0 ? Math.round(totalStudents / activeStreams) : 0;

  const run = (fn: () => Promise<{ success: boolean; error?: string }>, ok: string, onOk?: () => void, inModal = false) => {
    setError("");
    setFormError("");
    startTransition(async () => {
      const res = await fn();
      if (!res.success) { (inModal ? setFormError : setError)(res.error || "Something went wrong."); return; }
      onOk?.();
      flash(ok);
      router.refresh();
    });
  };

  const handleAddStream = () => {
    setStreamId(null);
    setStreamName("");
    setStreamClassId(classes[0]?.id || "");
    setStreamCapacity(40);
    setStreamTeacherId("");
    setOriginalTeacherId("");
    setFormError("");
    setStreamModalOpen(true);
  };

  const handleEditStream = (item: (typeof data)[number]) => {
    if (!item.streamId) return;
    setStreamId(item.streamId);
    setStreamName(item.stream);
    setStreamClassId(item.classId);
    setStreamCapacity(item.capacity);
    setStreamTeacherId(item.teacherId);
    setOriginalTeacherId(item.teacherId);
    setFormError("");
    setStreamModalOpen(true);
    setOpenMenuId(null);
  };

  const handleDeleteStream = (item: (typeof data)[number]) => {
    setOpenMenuId(null);
    if (!confirm(`Delete stream ${item.grade} ${item.stream}?`)) return;
    run(() => deleteStream(item.streamId), `${item.grade} ${item.stream} deleted.`);
  };

  const handleSaveStream = () => {
    run(async () => {
      const payload = { name: streamName, classId: streamClassId, capacity: Number(streamCapacity) };
      const res = streamId ? await updateStream(streamId, payload) : await createStream(payload);
      if (!res.success) return res;
      const id = streamId || res.id!;
      if (streamTeacherId !== originalTeacherId) {
        const t = await setClassTeacher(id, streamTeacherId || null);
        if (!t.success) return { success: false, error: `Stream saved, but the class teacher wasn't set: ${t.error}` };
      }
      return { success: true };
    }, streamId ? "Stream updated." : "Stream added.", () => setStreamModalOpen(false), true);
  };

  const handleAddClass = () => {
    setEditClassId(null);
    setClassName("");
    setClassBranchId(branches[0]?.id || "");
    setFormError("");
    setClassModalOpen(true);
  };

  const handleEditClass = (item: { classId: string; grade: string }) => {
    setEditClassId(item.classId);
    setClassName(item.grade);
    const cls = classes.find(c => c.id === item.classId);
    setClassBranchId(cls?.branchId || branches[0]?.id || "");
    setFormError("");
    setClassModalOpen(true);
    setOpenMenuId(null);
  };

  const handleDeleteClass = (item: { classId: string; grade: string }) => {
    setOpenMenuId(null);
    if (!confirm(`Delete class ${item.grade}? Classes with streams or students can't be deleted.`)) return;
    run(() => deleteClass(item.classId), `${item.grade} deleted.`);
  };

  const handleSaveClass = () => {
    run(
      () => (editClassId ? updateClass(editClassId, { name: className, branchId: classBranchId }) : createClass({ name: className, branchId: classBranchId })),
      editClassId ? "Class updated." : "Class added.",
      () => setClassModalOpen(false),
      true,
    );
  };

  const field = "w-full px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary-500";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Classes", value: totalClasses, icon: Layers, color: "from-primary-600 to-primary-800" },
          { label: "Students Enrolled", value: totalStudents, icon: Users, color: "from-emerald-500 to-teal-600" },
          { label: "Avg Stream Size", value: avgClassSize, icon: BookOpen, color: "from-blue-500 to-indigo-600" },
          { label: "Streams with Class Teacher", value: `${withTeacher} / ${activeStreams}`, icon: CheckCircle2, color: "from-rose-500 to-pink-600" },
        ].map(c => {
          const Icon = c.icon;
          return (
            <div key={c.label} className={`bg-gradient-to-br ${c.color} rounded-2xl p-4 text-white shadow-md flex items-center gap-3 relative overflow-hidden`}>
              <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0"><Icon className="w-5 h-5 text-white" /></div>
              <div>
                <p className="text-2xl font-black leading-tight">{c.value}</p>
                <p className="text-xs font-bold text-white/80">{c.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[500px]">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input type="text" placeholder="Search classes, streams, teachers..." aria-label="Search classes, streams or teachers"
                value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-400 w-64 placeholder:text-slate-400" />
            </div>
            <select aria-label="Filter streams" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}
              className="px-3 py-2 text-sm font-bold text-slate-600 bg-white border border-slate-200 rounded-xl">
              {FILTERS.map(f => <option key={f}>{f}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={handleAddClass} className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md">
              <Plus className="w-4 h-4" /> Add Class
            </button>
            <button onClick={handleAddStream} disabled={!classes.length} className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md disabled:opacity-50">
              <Plus className="w-4 h-4" /> Add Stream
            </button>
          </div>
        </div>

        {(error || notice) && (
          <div role={error ? "alert" : "status"} className={`mx-5 mt-4 px-4 py-2.5 rounded-xl text-sm font-bold border ${error ? "bg-red-50 text-red-700 border-red-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
            {error || notice}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredData.map(row => {
              const ratio = row.capacity > 0 ? row.enrolled / row.capacity : 0;
              const over = ratio > 1;
              const near = ratio >= 0.9 && !over;
              const label = !row.streamId ? "No streams" : over ? "Over capacity" : near ? "Nearly full" : "Active";
              const pill = !row.streamId ? "bg-slate-50 text-slate-600 border-slate-200" : over ? "bg-rose-50 text-rose-700 border-rose-100" : near ? "bg-amber-50 text-amber-700 border-amber-100" : "bg-emerald-50 text-emerald-700 border-emerald-100";
              const bar = over ? "bg-rose-500" : near ? "bg-amber-500" : "bg-emerald-500";
              const title = row.streamId ? `${row.grade} ${row.stream}` : row.grade;
              return (
                <div key={row.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-lg transition-all group overflow-hidden flex flex-col">
                  <div className="p-4 border-b border-slate-50 flex justify-between items-start bg-gradient-to-br from-slate-50 to-white">
                    <div>
                      <h3 className="font-black text-slate-800 text-lg">{row.grade}</h3>
                      <p className="text-slate-500 font-bold text-xs mt-0.5 uppercase tracking-wider">
                        Stream: <span className="font-black text-primary-700">{row.stream}</span>
                      </p>
                    </div>
                    <div className="relative">
                      <button onClick={() => setOpenMenuId(openMenuId === row.id ? null : row.id)} aria-label={`Actions for ${title}`} aria-expanded={openMenuId === row.id}
                        className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg">
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                      {openMenuId === row.id && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setOpenMenuId(null)}></div>
                          <div role="menu" className="absolute right-0 mt-1 w-44 bg-white rounded-xl shadow-lg border border-slate-100 py-1 z-20">
                            {row.streamId && (
                              <>
                                <button role="menuitem" onClick={() => handleEditStream(row)} className="w-full text-left px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2">
                                  <Edit className="w-4 h-4 text-slate-400" /> Edit Stream
                                </button>
                                <button role="menuitem" onClick={() => handleDeleteStream(row)} className="w-full text-left px-4 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2 border-b border-slate-50">
                                  <Trash2 className="w-4 h-4 text-rose-400" /> Delete Stream
                                </button>
                              </>
                            )}
                            <button role="menuitem" onClick={() => handleEditClass(row)} className="w-full text-left px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2">
                              <Edit className="w-4 h-4 text-slate-400" /> Edit Class
                            </button>
                            <button role="menuitem" onClick={() => handleDeleteClass(row)} className="w-full text-left px-4 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2">
                              <Trash2 className="w-4 h-4 text-rose-400" /> Delete Class
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400"><UserCheck className="w-4 h-4" /></div>
                      <div>
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Class Teacher</p>
                        <p className={`font-bold text-sm ${row.teacher ? "text-slate-800" : "text-amber-600"}`}>{row.streamId ? row.teacher || "Not assigned" : "–"}</p>
                      </div>
                    </div>
                    <div className="mt-auto pt-2">
                      <div className="flex justify-between items-end mb-2">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Enrollment</p>
                        <p className="text-xs font-black text-slate-600">
                          <span className={over ? "text-rose-600" : near ? "text-amber-600" : ""}>{row.enrolled}</span>
                          <span className="text-slate-400 mx-1">/</span>{row.capacity || "–"}
                        </p>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(ratio * 100, 100)}%` }}></div>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 py-3 bg-slate-50/50 border-t border-slate-50 flex justify-between items-center">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-wider ${pill}`}>{label}</span>
                    {row.streamId && (
                      <Link href={`/dashboard/student-life/attendance/daily?streamId=${row.streamId}`} className="text-[10px] font-black text-primary-600 hover:text-secondary-500 uppercase tracking-wider">
                        Roll call &amp; roster
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {filteredData.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Sparkles className="w-8 h-8 mb-3 opacity-20" />
              <p className="font-bold text-lg text-slate-500">No streams found</p>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 text-xs text-slate-500 bg-slate-50/60">
          <span className="font-bold">Showing <span className="text-primary-900">{filteredData.length}</span> of {data.length}</span>
        </div>
      </div>

      {classModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="class-modal-title">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl">
            <h3 id="class-modal-title" className="text-xl font-black text-slate-800 mb-4">{editClassId ? "Edit Class" : "Add Class"}</h3>
            {formError && <p role="alert" className="mb-3 text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{formError}</p>}
            <div className="space-y-4">
              <div>
                <label htmlFor="cls-branch" className="block text-sm font-bold text-slate-700 mb-1">Campus / Branch</label>
                <select id="cls-branch" className={field} value={classBranchId} onChange={e => setClassBranchId(e.target.value)}>
                  <option value="" disabled>Select Branch</option>
                  {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="cls-name" className="block text-sm font-bold text-slate-700 mb-1">Class Name</label>
                <input id="cls-name" type="text" className={field} placeholder="e.g. Grade 7" value={className} onChange={e => setClassName(e.target.value)} />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 mt-6">
              <button onClick={() => setClassModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl" disabled={isPending}>Cancel</button>
              <button onClick={handleSaveClass} disabled={isPending || !className.trim() || !classBranchId}
                className="px-4 py-2 text-sm font-black text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md disabled:opacity-50">
                {isPending ? "Saving..." : "Save Class"}
              </button>
            </div>
          </div>
        </div>
      )}

      {streamModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="stream-modal-title">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl">
            <h3 id="stream-modal-title" className="text-xl font-black text-slate-800 mb-4">{streamId ? "Edit Stream" : "Add Stream"}</h3>
            {formError && <p role="alert" className="mb-3 text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{formError}</p>}
            <div className="space-y-4">
              <div>
                <label htmlFor="st-class" className="block text-sm font-bold text-slate-700 mb-1">Class</label>
                <select id="st-class" className={field} value={streamClassId} onChange={e => setStreamClassId(e.target.value)}>
                  <option value="" disabled>Select Class</option>
                  {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="st-name" className="block text-sm font-bold text-slate-700 mb-1">Stream Name</label>
                <input id="st-name" type="text" className={field} placeholder="e.g. North" value={streamName} onChange={e => setStreamName(e.target.value)} />
              </div>
              <div>
                <label htmlFor="st-cap" className="block text-sm font-bold text-slate-700 mb-1">Capacity</label>
                <input id="st-cap" type="number" min={1} max={500} className={field} value={streamCapacity}
                  onChange={e => setStreamCapacity(e.target.value === "" ? "" : Number(e.target.value))} />
              </div>
              <div>
                <label htmlFor="st-teacher" className="block text-sm font-bold text-slate-700 mb-1">Class Teacher</label>
                <select id="st-teacher" className={field} value={streamTeacherId} onChange={e => setStreamTeacherId(e.target.value)}>
                  <option value="">Not assigned</option>
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.firstName} {t.lastName}{t.jobTitle ? ` · ${t.jobTitle}` : ""}</option>)}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 mt-6">
              <button onClick={() => setStreamModalOpen(false)} className="px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl" disabled={isPending}>Cancel</button>
              <button onClick={handleSaveStream} disabled={isPending || !streamName.trim() || !streamClassId || streamCapacity === ""}
                className="px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md disabled:opacity-50">
                {isPending ? "Saving..." : "Save Stream"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
