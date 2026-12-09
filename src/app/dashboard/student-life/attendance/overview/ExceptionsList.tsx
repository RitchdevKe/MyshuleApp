"use client";
import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, X } from "lucide-react";
import type { AttendanceException } from "@/app/actions/student-life/attendance";

const TYPE_CLS: Record<AttendanceException["type"], string> = {
  "Consecutive Absence": "text-rose-700 bg-rose-100",
  "Chronic Absence": "text-orange-700 bg-orange-100",
  Lateness: "text-slate-600 bg-slate-100",
};
const DOT: Record<AttendanceException["priority"], string> = {
  High: "bg-rose-500",
  Medium: "bg-amber-500",
  Low: "bg-slate-400",
};

export default function ExceptionsList({ exceptions, termName }: { exceptions: AttendanceException[]; termName: string }) {
  const [selected, setSelected] = useState<AttendanceException | null>(null);

  return (
    <div className="lg:col-span-2 bg-rose-50/50 backdrop-blur-md rounded-3xl p-6 border border-rose-100/60 shadow-sm">
      <h3 className="text-sm font-black text-rose-800 uppercase tracking-wider mb-1 flex items-center gap-2">
        <AlertCircle className="w-5 h-5 text-rose-600" /> Attendance Exceptions
      </h3>
      <p className="text-xs font-bold text-rose-700/60 mb-5">
        {termName ? `${termName}: absent the last 3 roll calls, under 80% attendance (5+ days recorded), or late 3+ times.` : "Set up an academic term to see exceptions."}
      </p>
      <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
        {exceptions.length === 0 ? (
          <div className="p-4 bg-emerald-50/80 border border-emerald-100 rounded-2xl text-center">
            <span className="text-sm font-bold text-emerald-800">No attendance exceptions to display.</span>
          </div>
        ) : exceptions.map(a => (
          <button
            type="button"
            key={a.key}
            onClick={() => setSelected(a)}
            className="w-full text-left p-4 bg-white/80 border border-rose-100 rounded-2xl flex items-center justify-between gap-3 shadow-sm hover:shadow-md transition-shadow"
          >
            <span className="flex items-center gap-4">
              <span className={`w-3 h-3 rounded-full shrink-0 ${DOT[a.priority]}`} />
              <span className="text-sm font-bold text-slate-800">{a.title}</span>
            </span>
            <span className={`text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-xl whitespace-nowrap ${TYPE_CLS[a.type]}`}>{a.type}</span>
          </button>
        ))}
      </div>

      {selected && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className={`p-6 text-white ${selected.priority === "High" ? "bg-rose-600" : selected.priority === "Medium" ? "bg-amber-600" : "bg-slate-600"}`}>
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-black">{selected.type}</h2>
                  <span className="inline-block mt-1 text-sm font-bold bg-white/20 px-2 py-0.5 rounded-lg">{selected.priority} priority</span>
                </div>
                <button onClick={() => setSelected(null)} aria-label="Close" className="p-2 bg-white/10 hover:bg-white/20 rounded-xl">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-6 bg-slate-50">
              <h3 className="text-lg font-bold text-slate-800 mb-2">{selected.title}</h3>
              <p className="text-sm text-slate-600 mb-6">{selected.details}</p>
              <div className="flex justify-end gap-3">
                <button onClick={() => setSelected(null)} className="px-4 py-2 bg-slate-200 text-slate-700 hover:bg-slate-300 rounded-xl text-sm font-bold">Close</button>
                <Link
                  href={`/dashboard/student-life/attendance/students?student=${selected.studentId}`}
                  className="px-4 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl text-sm font-bold"
                >
                  View attendance history
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
