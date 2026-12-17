"use client";

import React from "react";
import { BarChart2, TrendingUp, TrendingDown, Users, BookOpen, Printer, Download } from "lucide-react";

import { downloadCsv } from "../_lib/csv";
import type { getOverviewData } from "./actions";

type OverviewData = Awaited<ReturnType<typeof getOverviewData>>;

export default function OverviewClient({ initialData }: { initialData: OverviewData }) {
  const exportCsv = () => {
    const d = initialData;
    downloadCsv("academic-overview.csv", [
      ["Metric", "Value"],
      ["Overall average %", d.overallAverage], ["Pass rate %", d.passRate],
      ["Students improved %", d.studentsImproved], ["Students declining %", d.studentsDeclining],
      ["Outstanding (>=80)", d.outstanding], ["At risk (<40)", d.atRisk],
      ["Active students", d.totalStudents], ["Attendance rate %", d.attendanceRate],
      ["Exam results counted", d.resultCount], ["Attendance records counted", d.attendanceCount],
      [], ["Class", "Students with results", "Average %", "Pass rate %"],
      ...d.classBreakdown.map(c => [c.name, c.students, c.average, c.passRate]),
      [], ["Term", "Average %"], ...d.trendData.map(t => [t.name, t.average]),
    ]);
  };

  return (
    <div className="p-6 space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white/50 p-4 rounded-xl border border-slate-200 shadow-sm print:hidden">
        <p className="text-xs font-bold text-slate-500">
          Based on {initialData.resultCount} exam results and {initialData.attendanceCount} attendance records for the selected filter.
        </p>
        <div className="flex gap-2">
          <button onClick={() => window.print()} className="flex items-center gap-2 bg-white border border-slate-200 text-slate-700 px-4 py-1.5 rounded-lg text-sm font-bold hover:bg-slate-50 transition">
            <Printer className="w-4 h-4" /> Print / PDF
          </button>
          <button onClick={exportCsv} className="flex items-center gap-2 bg-white border border-slate-200 text-slate-700 px-4 py-1.5 rounded-lg text-sm font-bold hover:bg-slate-50 transition">
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* KPI Dashboard */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
         <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 p-4 rounded-2xl shadow-sm text-center">
           <div className="text-3xl font-black text-indigo-600 mb-1">{initialData.overallAverage}%</div>
           <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Overall Average</div>
         </div>
         <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 p-4 rounded-2xl shadow-sm text-center">
           <div className="text-3xl font-black text-emerald-600 mb-1">{initialData.passRate}%</div>
           <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Pass Rate</div>
         </div>
         <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 p-4 rounded-2xl shadow-sm text-center flex flex-col justify-center items-center">
           <div className="text-3xl font-black text-emerald-500 mb-1 flex items-center gap-1"><TrendingUp className="w-5 h-5"/> {initialData.studentsImproved}%</div>
           <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Students Improved</div>
         </div>
         <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 p-4 rounded-2xl shadow-sm text-center flex flex-col justify-center items-center">
           <div className="text-3xl font-black text-amber-500 mb-1 flex items-center gap-1"><TrendingDown className="w-5 h-5"/> {initialData.studentsDeclining}%</div>
           <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Students Declining</div>
         </div>
         <div className="bg-indigo-50 border border-indigo-100 p-4 rounded-2xl shadow-sm text-center">
           <div className="text-3xl font-black text-indigo-700 mb-1">{initialData.outstanding}</div>
           <div className="text-[10px] font-black uppercase tracking-wider text-indigo-500">Outstanding (Top)</div>
         </div>
         <div className="bg-rose-50 border border-rose-100 p-4 rounded-2xl shadow-sm text-center">
           <div className="text-3xl font-black text-rose-700 mb-1">{initialData.atRisk}</div>
           <div className="text-[10px] font-black uppercase tracking-wider text-rose-500">At-Risk Students</div>
         </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* School-wide Trend */}
        <div className="lg:col-span-2 bg-white/80 backdrop-blur-xl border border-slate-200/60 rounded-2xl p-6 shadow-sm">
           <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-6 flex items-center gap-2">
             <BarChart2 className="w-4 h-4 text-indigo-500" /> School-Wide Performance Trend
           </h3>
           <div className="h-48 flex items-end gap-4 relative border-b border-slate-200 pb-4">
              <div className="absolute left-0 top-0 bottom-0 w-8 flex flex-col justify-between text-[10px] font-bold text-slate-400">
                 <span>100%</span>
                 <span>75%</span>
                 <span>50%</span>
                 <span>25%</span>
              </div>
              <div className="ml-10 flex-1 flex justify-between h-full items-end gap-2">
                 {initialData.trendData.map((val, i) => (
                    <div key={i} className="flex-1 flex justify-center items-end h-full group relative">
                       <div className="absolute -top-8 bg-slate-800 text-white text-[10px] font-black px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity">
                          {val.average}%
                       </div>
                       <div className={`w-full max-w-[60px] rounded-t-sm transition-colors ${i === initialData.trendData.length - 1 ? 'bg-indigo-500' : 'bg-slate-300 group-hover:bg-indigo-300'}`} style={{ height: `${val.average}%` }}></div>
                    </div>
                 ))}
                 {initialData.trendData.length === 0 && (
                   <div className="w-full text-center text-sm text-slate-400 self-center">No trend data available.</div>
                 )}
              </div>
           </div>
           <div className="ml-10 flex justify-between mt-4">
              {initialData.trendData.map((term, i) => (
                 <div key={i} className={`text-[10px] font-bold text-center flex-1 ${i === initialData.trendData.length - 1 ? 'text-indigo-600' : 'text-slate-500'}`}>{term.name}</div>
              ))}
           </div>
        </div>

        {/* Quick Stats */}
        <div className="bg-slate-50 border border-slate-200/60 rounded-2xl p-6 flex flex-col justify-center space-y-6 shadow-sm">
           <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-2 flex items-center gap-2">
             <BookOpen className="w-4 h-4 text-emerald-500" /> Top Subjects
           </h3>
           <div className="space-y-4">
              {initialData.topSubjects.map((subject, idx) => (
                <div key={idx}>
                   <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                      <span>{subject.name}</span>
                      <span>{subject.average}%</span>
                   </div>
                   <div className="w-full bg-slate-200 rounded-full h-2"><div className="bg-emerald-500 h-2 rounded-full" style={{ width: `${subject.average}%` }}></div></div>
                </div>
              ))}
              {initialData.topSubjects.length === 0 && (
                <div className="text-sm text-slate-400 text-center">No subject data available.</div>
              )}
           </div>

           <div className="mt-6 pt-4 border-t border-slate-200 space-y-4">
              <div>
                 <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Total Active Students</span>
                    <span>{initialData.totalStudents}</span>
                 </div>
              </div>
              <div>
                 <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Average Attendance</span>
                    <span>{initialData.attendanceRate}%</span>
                 </div>
                 <div className="w-full bg-slate-200 rounded-full h-2"><div className="bg-indigo-500 h-2 rounded-full" style={{ width: `${initialData.attendanceRate}%` }}></div></div>
              </div>
           </div>
        </div>
      </div>

      {/* Per-class breakdown (real) */}
      <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 rounded-2xl p-6 shadow-sm">
        <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2">
           <Users className="w-4 h-4 text-indigo-500" /> Performance by Class
        </h3>
        {initialData.classBreakdown.length === 0 ? (
          <p className="text-sm text-slate-400">No exam results for the selected filter.</p>
        ) : (
          <div className="space-y-3">
            {initialData.classBreakdown.map(c => (
              <div key={c.name} className="flex items-center justify-between p-4 bg-slate-50/50 border border-slate-200 rounded-xl">
                <div>
                  <div className="font-bold text-slate-800">{c.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{c.students} students with results</div>
                </div>
                <div className="text-right">
                  <div className={`font-black text-lg ${Number(c.average) >= 50 ? "text-emerald-600" : "text-rose-600"}`}>{c.average}%</div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">Pass rate {c.passRate}%</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
