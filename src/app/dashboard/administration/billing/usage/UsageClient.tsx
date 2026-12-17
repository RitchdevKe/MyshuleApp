"use client";

import React from "react";
import { HardDrive, Users, MessageSquare, Cloud, AlertCircle, ArrowUpRight, FileText } from "lucide-react";

interface UsageStats {
  studentCount: number;
  activeStudentCount: number;
  staffCount: number;
  userCount: number;
  invoiceCount: number;
}

interface UsageClientProps {
  stats: UsageStats;
}

type Metric = { title: string; icon: any; used: number; limit: number | null; unit: string; color: string; alert: boolean; alertText?: string; note?: string };

export default function UsageClient({ stats }: UsageClientProps) {
  // No plan quotas are configured in the system yet, so limits are null (shown as "No limit set") rather than invented numbers.
  const metrics: Metric[] = [
    { title: "Student Profiles", icon: Users, used: stats.studentCount, limit: null, unit: "students", color: "bg-primary-500", alert: false, note: `${stats.activeStudentCount.toLocaleString()} active` },
    { title: "Staff Profiles", icon: Users, used: stats.staffCount, limit: null, unit: "staff", color: "bg-emerald-500", alert: false },
    { title: "User Accounts", icon: HardDrive, used: stats.userCount, limit: null, unit: "users", color: "bg-indigo-500", alert: false },
    { title: "Fee Invoices (Finance)", icon: FileText, used: stats.invoiceCount, limit: null, unit: "invoices", color: "bg-amber-500", alert: false },
  ];

  return (
    <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden min-h-[500px] p-6 space-y-8">
      
      <div>
         <h2 className="text-xl font-black text-slate-800 mb-2">Usage & Quotas</h2>
         <p className="text-sm font-medium text-slate-500">Live counts for your school. No plan quotas are configured yet.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
         {metrics.map((metric, idx) => {
            const percentage = metric.limit ? Math.min(100, (metric.used / metric.limit) * 100) : 0;
            const Icon = metric.icon;
            
            return (
               <div key={idx} className={`bg-white border p-6 rounded-2xl shadow-sm transition-all ${metric.alert ? 'border-amber-200 bg-amber-50/10' : 'border-slate-200/60'}`}>
                  <div className="flex justify-between items-start mb-6">
                     <div className="flex items-center gap-3">
                        <div className={`p-2.5 rounded-xl bg-slate-50 text-slate-500`}>
                           <Icon className="w-5 h-5" />
                        </div>
                        <h3 className="font-bold text-slate-800">{metric.title}</h3>
                     </div>
                     {metric.alert && (
                        <div className="flex items-center gap-1.5 px-3 py-1 bg-amber-100 text-amber-700 rounded-lg text-xs font-bold">
                           <AlertCircle className="w-3.5 h-3.5" />
                           Low Quota
                        </div>
                     )}
                  </div>
                  
                  <div className="mb-2 flex justify-between items-end">
                     <div className="text-3xl font-black text-slate-800">
                        {metric.used.toLocaleString()} <span className="text-sm font-bold text-slate-400">{metric.limit ? `/ ${metric.limit.toLocaleString()} ` : ""}{metric.unit}</span>
                     </div>
                     <div className="text-sm font-bold text-slate-500">
                        {metric.limit ? `${percentage.toFixed(1)}%` : (metric.note || "No limit set")}
                     </div>
                  </div>
                  
                  <div className="w-full bg-slate-100 rounded-full h-3 mb-4">
                     <div className={`${metric.color} h-3 rounded-full transition-all duration-1000`} style={{ width: `${percentage}%` }}></div>
                  </div>
                  
                  {metric.alert ? (
                     <div className="flex justify-between items-center mt-4 pt-4 border-t border-slate-100">
                        <span className="text-xs font-bold text-amber-600">{metric.alertText}</span>
                        <button className="flex items-center gap-1 text-xs font-bold text-white bg-primary-900 hover:bg-primary-800 px-3 py-1.5 rounded-lg transition-colors">
                           Top Up <ArrowUpRight className="w-3 h-3" />
                        </button>
                     </div>
                  ) : (
                     <div className="flex justify-between items-center mt-4 pt-4 border-t border-slate-100 opacity-0 pointer-events-none select-none">
                        {/* Placeholder for alignment */}
                        <span className="text-xs">Placeholder</span>
                     </div>
                  )}
               </div>
            );
         })}
      </div>
    </div>
  );
}
