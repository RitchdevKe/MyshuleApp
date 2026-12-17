"use client";
import React, { useState } from "react";
import { GraduationCap, BarChart2, BookOpen, CheckSquare, Users, FileText, Briefcase, Filter } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { getAcademicFilterOptions } from "../layout-actions";

type FilterOptions = Awaited<ReturnType<typeof getAcademicFilterOptions>>;

const selectCls =
  "bg-white/80 backdrop-blur-xl border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm focus:outline-none focus:border-indigo-500";

export default function AcademicReportsShell({
  children,
  options,
}: {
  children: React.ReactNode;
  options: FilterOptions;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const filters = options;
  const [yearId, setYearId] = useState(searchParams.get("year") ?? "");
  const [termId, setTermId] = useState(searchParams.get("term") ?? "");
  const [classId, setClassId] = useState(searchParams.get("class") ?? "");


  const tabs = [
    { id: "overview", label: "Overview", icon: GraduationCap },
    { id: "performance", label: "Performance", icon: BarChart2 },
    { id: "assessment", label: "Assessment", icon: BookOpen },
    { id: "attendance", label: "Attendance", icon: CheckSquare },
    { id: "students", label: "Students", icon: Users },
    { id: "teachers", label: "Teachers", icon: Briefcase },
    { id: "documents", label: "Documents", icon: FileText },
  ];

  const yearName = (id: string) => filters?.years.find(y => y.id === id)?.name ?? "";
  const termOptions = (filters?.terms || []).filter(t => !yearId || t.academicYearId === yearId);

  const applyFilters = () => {
    const p = new URLSearchParams();
    if (yearId) p.set("year", yearId);
    if (termId) p.set("term", termId);
    if (classId) p.set("class", classId);
    const q = p.toString();
    router.push(q ? `${pathname}?${q}` : pathname);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Contextual Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-primary-900 p-5 rounded-3xl border border-primary-800 shadow-lg shadow-primary-900/20">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight capitalize">
            Academic Reports
          </h1>
          <p className="text-sm text-primary-100 font-medium mt-1">
            Analyze school-wide academic performance, assessments, and attendance.
          </p>
        </div>
      </div>

      {/* Universal Filter Bar: writes ?year=&term=&class= which every tab reads */}
      <div className="bg-white/80 backdrop-blur-xl border border-white p-4 rounded-2xl shadow-sm flex flex-wrap items-center gap-4 print:hidden">
        <div className="flex items-center gap-2 text-slate-500 font-bold text-xs uppercase tracking-wider mr-2">
          <Filter className="w-4 h-4" /> Global Filter
        </div>

        <select aria-label="Academic year" value={yearId} onChange={e => { setYearId(e.target.value); setTermId(""); }} className={selectCls}>
          <option value="">Academic Year: All Years</option>
          {filters?.years.map(y => (
            <option key={y.id} value={y.id}>
              Academic Year: {y.name}{y.isActiveYear ? " (Active)" : ""}
            </option>
          ))}
        </select>

        <select aria-label="Term" value={termId} onChange={e => setTermId(e.target.value)} className={selectCls}>
          <option value="">Term: All Terms</option>
          {termOptions.map(t => (
            <option key={t.id} value={t.id}>
              Term: {t.name}{yearId ? "" : ` (${yearName(t.academicYearId)})`}{t.isActiveTerm ? " (Active)" : ""}
            </option>
          ))}
        </select>

        <select aria-label="Class" value={classId} onChange={e => setClassId(e.target.value)} className={selectCls}>
          <option value="">Grade: All Grades</option>
          {filters?.classes.map(c => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <button type="button" onClick={applyFilters} className="bg-primary-900 text-white text-xs font-bold px-4 py-1.5 rounded-lg shadow-sm hover:bg-secondary-500 transition-colors ml-auto">
          Apply Filters
        </button>
      </div>

      {/* Dynamic Tab Navigation */}
      <div className="flex space-x-2 bg-white/80 backdrop-blur-xl p-1.5 rounded-2xl overflow-x-auto border border-white/60 backdrop-blur-md shadow-sm hide-scrollbar">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = pathname === `/dashboard/reports/academic/${tab.id}`;
          return (
            <Link
              key={tab.id}
              href={`/dashboard/reports/academic/${tab.id}${qs ? `?${qs}` : ""}`}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl whitespace-nowrap transition-all duration-300 ${
                isActive
                  ? "bg-secondary-500 text-white shadow-sm border border-secondary-600"
                  : "text-slate-500 hover:text-slate-800 hover:bg-white/50 border border-transparent"
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
              {tab.label}
            </Link>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden min-h-[500px]">
        {children}
      </div>
    </div>
  );
}
