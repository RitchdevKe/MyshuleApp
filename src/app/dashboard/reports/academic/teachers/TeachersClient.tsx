"use client";
import React from "react";
import { Briefcase, BookOpen, Users, Award, Download, Printer } from "lucide-react";
import type { getTeachersReportData } from "./actions";
import { downloadCsv } from "../_lib/csv";

type TeacherData = Awaited<ReturnType<typeof getTeachersReportData>>;

export default function TeachersClient({ data }: { data: TeacherData }) {
  const exportCsv = () =>
    downloadCsv("teacher-report.csv", [
      ["Student-teacher ratio", data.ratio ?? "n/a"], ["Active students", data.totalStudents], ["Teachers with allocations", data.teacherCount],
      [], ["Educator", "Subjects", "Classes/streams", "Results marked", "Avg score %"],
      ...data.teachers.map(t => [t.name, t.subject, t.classes, t.resultsMarked, t.avgScore ?? ""]),
    ]);

  const card = (icon: React.ReactNode, value: React.ReactNode, label: string, note: string) => (
    <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 p-6 rounded-2xl shadow-sm text-center">
      <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mx-auto mb-4">{icon}</div>
      <div className="text-3xl font-black text-slate-800 mb-1">{value}</div>
      <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{label}</div>
      <div className="text-xs text-slate-500 font-medium mt-2">{note}</div>
    </div>
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center print:hidden">
         <div>
            <h2 className="text-lg font-black text-slate-800">Teacher Effectiveness</h2>
            <p className="text-sm text-slate-500">Subject allocations and the exam averages of the streams each teacher teaches.</p>
         </div>
         <div className="flex gap-2">
           <button onClick={() => window.print()} className="flex items-center gap-1 bg-white border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold"><Printer className="w-4 h-4" /> Print</button>
           <button onClick={exportCsv} className="flex items-center gap-1 bg-white border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold"><Download className="w-4 h-4" /> CSV</button>
         </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 print:hidden">
        {card(<Briefcase className="w-6 h-6" />, data.ratio ? `${data.ratio}:1` : "–", "Student-Teacher Ratio", "Active students / teachers with allocations")}
        {card(<Users className="w-6 h-6" />, data.teacherCount, "Teachers Allocated", "In the selected year/class")}
        {card(<BookOpen className="w-6 h-6" />, data.totalStudents, "Active Students", "In the selected class")}
      </div>

      <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 rounded-2xl shadow-sm overflow-hidden flex flex-col">
         <div className="p-5 border-b border-slate-100 bg-slate-50/50">
            <h3 className="font-black text-slate-800 flex items-center gap-2">
               <Award className="w-4 h-4 text-indigo-500" /> Performance by Educator
            </h3>
            <p className="text-xs text-slate-500 mt-1">Syllabus coverage and ratings are not recorded in the system, so they are not shown.</p>
         </div>
         <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
               <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                     <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Educator Name</th>
                     <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Subjects</th>
                     <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Classes Assigned</th>
                     <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Results Marked</th>
                     <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-center">Avg. Class Score</th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-slate-50">
                  {data.teachers.map((teacher, i) => (
                     <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                        <td className="p-4 font-bold text-slate-800 text-sm">{teacher.name}</td>
                        <td className="p-4 text-sm font-medium text-slate-600">{teacher.subject}</td>
                        <td className="p-4 text-center text-sm font-black text-slate-700">{teacher.classes}</td>
                        <td className="p-4 text-center text-sm font-black text-slate-700">{teacher.resultsMarked}</td>
                        <td className="p-4 text-center text-sm font-black text-indigo-600">{teacher.avgScore ? `${teacher.avgScore}%` : "–"}</td>
                     </tr>
                  ))}
                  {data.teachers.length === 0 && (
                     <tr>
                        <td colSpan={5} className="p-8 text-center text-slate-500 text-sm">
                           No active teachers with subject allocations for the selected filter.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </div>
      </div>
    </div>
  );
}
