"use client";
import React, { useState } from "react";
import { AlertTriangle, Users, Download, Printer } from "lucide-react";
import type { getAttendanceReportData } from "./actions";
import { downloadCsv } from "../_lib/csv";

type ReportData = Awaited<ReturnType<typeof getAttendanceReportData>>;

export default function AttendanceClient({ initialData: data }: { initialData: ReportData }) {
  const [showList, setShowList] = useState(false);

  const exportCsv = () =>
    downloadCsv("attendance-report.csv", [
      ["Overall rate %", data.overallRate ?? "n/a"], ["Today rate %", data.todayRate ?? "n/a"],
      ["Records", data.recordCount], ["Students", data.studentCount],
      [], ["Class", "Records", "Rate %"], ...data.gradeRates.map(g => [g.grade, g.records, g.rate]),
      [], ["Chronic absentees (<80%)"], ["Adm No", "Name", "Class", "Present", "Records", "Rate %"],
      ...data.chronic.map(s => [s.admNo, s.name, s.className, s.present, s.total, s.rate]),
    ]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3 print:hidden">
         <div>
            <h2 className="text-lg font-black text-slate-800">Attendance Insights</h2>
            <p className="text-sm text-slate-500">{data.recordCount} roll-call records for {data.studentCount} students in the selected filter.</p>
         </div>
         <div className="flex items-center gap-2">
           <div className="bg-indigo-50 border border-indigo-100 text-indigo-700 px-4 py-2 rounded-xl text-sm font-black">
              Overall: {data.overallRate ?? "–"}{data.overallRate ? "%" : ""} · Today: {data.todayRate ? `${data.todayRate}%` : "no roll call"}
           </div>
           <button onClick={() => window.print()} className="flex items-center gap-1 bg-white border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold"><Printer className="w-4 h-4" /> Print</button>
           <button onClick={exportCsv} className="flex items-center gap-1 bg-white border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold"><Download className="w-4 h-4" /> CSV</button>
         </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
         <div className="bg-rose-50 border border-rose-100 rounded-2xl p-6 shadow-sm">
            <h3 className="text-sm font-black text-rose-800 uppercase tracking-wider mb-2 flex items-center gap-2">
               <AlertTriangle className="w-4 h-4 text-rose-500" /> Chronic Absenteeism
            </h3>
            <p className="text-xs text-rose-600 mb-6">Students with attendance below 80%.</p>
            <div className="text-center mb-6">
               <div className="text-5xl font-black text-rose-700 mb-2">{data.chronicCount}</div>
               <div className="text-xs font-bold text-rose-500 uppercase">Students At Risk</div>
            </div>
            <button onClick={() => setShowList(v => !v)} className="w-full bg-white border border-rose-200 text-slate-700 py-2.5 rounded-xl text-xs font-bold shadow-sm hover:bg-rose-100 print:hidden">
               {showList ? "Hide" : "View"} Student List
            </button>
            <p className="text-[10px] text-rose-500 mt-2 print:hidden">Parent SMS alerts are not available: no SMS gateway is configured.</p>
         </div>

         <div className="lg:col-span-2 bg-white/80 backdrop-blur-xl border border-slate-200/60 rounded-2xl shadow-sm p-6">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-6 flex items-center gap-2">
               <Users className="w-4 h-4 text-indigo-500" /> Attendance by Class
            </h3>
            {data.gradeRates.length === 0 ? (
               <div className="text-center text-slate-500 text-sm py-8">No attendance data found for the selected filter.</div>
            ) : (
               <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {data.gradeRates.map(item => (
                     <div key={item.grade} className="bg-slate-50 border border-slate-100 rounded-xl p-4 text-center">
                        <div className="text-xs font-bold text-slate-500 mb-2">{item.grade}</div>
                        <div className={`text-2xl font-black mb-1 ${Number(item.rate) < 80 ? 'text-amber-600' : 'text-slate-800'}`}>{item.rate}%</div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase">{item.records} records</div>
                     </div>
                  ))}
               </div>
            )}
         </div>
      </div>

      {(showList || false) && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {data.chronic.length === 0 ? <p className="p-4 text-sm text-slate-400">No students below 80%.</p> : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3 text-left">Adm No</th><th className="p-3 text-left">Name</th><th className="p-3 text-left">Class</th><th className="p-3 text-right">Present / Records</th><th className="p-3 text-right">Rate</th></tr></thead>
              <tbody>{data.chronic.map(s => (
                <tr key={s.admNo} className="border-t border-slate-100"><td className="p-3">{s.admNo}</td><td className="p-3 font-bold">{s.name}</td><td className="p-3">{s.className}</td><td className="p-3 text-right">{s.present} / {s.total}</td><td className="p-3 text-right font-black text-rose-600">{s.rate}%</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
