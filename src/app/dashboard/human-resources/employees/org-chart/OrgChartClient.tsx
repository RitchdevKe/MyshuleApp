"use client";

import React, { useState } from "react";
import { Users, Briefcase, GraduationCap, Building2, Utensils, Shield, ChevronDown, ChevronUp, Printer } from "lucide-react";

type Staff = {
  id: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  department: string;
};

const getInitials = (first: string, last: string) => `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();

const getDepartmentIcon = (dept: string) => {
  switch (dept.toUpperCase()) {
    case "ACADEMICS": return <GraduationCap className="w-6 h-6" />;
    case "ADMINISTRATION": return <Briefcase className="w-6 h-6" />;
    case "TRANSPORT": return <Users className="w-6 h-6" />;
    case "KITCHEN": return <Utensils className="w-6 h-6" />;
    case "SUPPORT": return <Shield className="w-6 h-6" />;
    default: return <Building2 className="w-6 h-6" />;
  }
};

const getDepartmentColor = (dept: string) => {
  switch (dept.toUpperCase()) {
    case "ACADEMICS": return "bg-blue-50 text-blue-600 hover:border-blue-500";
    case "ADMINISTRATION": return "bg-emerald-50 text-emerald-600 hover:border-emerald-500";
    case "TRANSPORT": return "bg-amber-50 text-amber-600 hover:border-amber-500";
    case "KITCHEN": return "bg-orange-50 text-orange-600 hover:border-orange-500";
    case "SUPPORT": return "bg-purple-50 text-purple-600 hover:border-purple-500";
    default: return "bg-slate-50 text-slate-600 hover:border-slate-500";
  }
};

const isTopTitle = (t: string) => /principal|head ?teacher|director/i.test(t) && !/deputy/i.test(t);
const isHeadTitle = (t: string) => /head|manager|lead|deputy|hod/i.test(t);

export default function OrgChartClient({ staff }: { staff: Staff[] }) {
  // Heads of school come from real job titles only; nobody is invented or promoted by position in the list.
  const leaders = staff.filter((s) => isTopTitle(s.jobTitle));
  const remainingStaff = staff.filter((s) => !isTopTitle(s.jobTitle));

  const departments = remainingStaff.reduce((acc, s) => {
    const dept = s.department || "OTHER";
    (acc[dept] ||= []).push(s);
    return acc;
  }, {} as Record<string, Staff[]>);
  const deptNames = Object.keys(departments);

  const [expandedDepts, setExpandedDepts] = useState<Record<string, boolean>>(
    deptNames.reduce((acc, dept) => ({ ...acc, [dept]: true }), {}),
  );
  const toggleDept = (dept: string) => setExpandedDepts((prev) => ({ ...prev, [dept]: !prev[dept] }));

  return (
    <>
      <div className="flex justify-between items-center bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-4 print:hidden">
        <div className="ml-2">
          <h2 className="text-lg font-black text-slate-800">Organizational Structure</h2>
          <p className="text-xs font-bold text-slate-500">
            {staff.length} active staff by department. Department heads are staff whose job title contains Head, Manager, Lead, Deputy or HOD.
          </p>
        </div>
        <button onClick={() => window.print()} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200/60 hover:bg-slate-50 text-slate-700 rounded-xl font-bold text-sm transition-all shadow-sm">
          <Printer className="w-4 h-4" />
          Print / Save PDF
        </button>
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm p-8 overflow-x-auto">
        {staff.length === 0 ? (
          <p className="text-center text-sm font-bold text-slate-500 py-8">No active staff yet. Add staff in the Directory.</p>
        ) : (
          <div className="flex flex-col items-center min-w-max pb-12">
            <div className="flex flex-col items-center">
              <div className="flex gap-4">
                {leaders.length ? (
                  leaders.map((p) => (
                    <div key={p.id} className="w-64 bg-slate-900 rounded-2xl p-4 shadow-lg text-center relative z-10">
                      <div className="w-16 h-16 mx-auto bg-white/10 rounded-full flex items-center justify-center mb-3">
                        <span className="text-xl font-black text-white">{getInitials(p.firstName, p.lastName)}</span>
                      </div>
                      <h3 className="text-lg font-black text-white">{p.firstName} {p.lastName}</h3>
                      <p className="text-sm font-bold text-slate-300">{p.jobTitle}</p>
                    </div>
                  ))
                ) : (
                  <div className="w-64 border-2 border-dashed border-slate-300 rounded-2xl p-4 text-center text-sm font-bold text-slate-500">
                    No principal / head teacher on record. Set a staff member&apos;s job title to &quot;Principal&quot; in the Directory.
                  </div>
                )}
              </div>
              {deptNames.length > 0 && <div className="w-0.5 h-12 bg-slate-300"></div>}
            </div>

            {deptNames.length > 0 && (
              <div className="relative flex justify-center w-full">
                <div className="absolute top-0 h-0.5 bg-slate-300" style={{ width: `${(deptNames.length - 1) * 320}px` }}></div>
                <div className="flex justify-center gap-16 relative mt-0">
                  {Object.entries(departments).map(([deptName, deptStaff]) => {
                    const heads = deptStaff.filter((s) => isHeadTitle(s.jobTitle));
                    const members = deptStaff.filter((s) => !isHeadTitle(s.jobTitle));
                    const isExpanded = expandedDepts[deptName] ?? true;
                    return (
                      <div key={deptName} className="flex flex-col items-center" data-dept={deptName}>
                        <div className="w-0.5 h-8 bg-slate-300"></div>
                        <div
                          className={`w-64 bg-white border border-slate-200 shadow-sm rounded-2xl p-4 text-center relative z-10 cursor-pointer transition-all hover:shadow-md ${getDepartmentColor(deptName)}`}
                          onClick={() => toggleDept(deptName)}
                        >
                          <div className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center mb-2 bg-white/50 shadow-sm border border-black/5">
                            {getDepartmentIcon(deptName)}
                          </div>
                          <h3 className="text-base font-black text-slate-800">{deptName}</h3>
                          <p className="text-xs font-bold text-slate-500">
                            {heads.length ? heads.map((h) => `${h.firstName} ${h.lastName} (${h.jobTitle})`).join(", ") : "No head assigned"}
                          </p>
                          <p className="text-xs font-bold text-slate-400 mb-1">{deptStaff.length} staff</p>
                          <div className="flex items-center justify-center text-slate-400">
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </div>
                        </div>

                        {isExpanded && (
                          <>
                            <div className="w-0.5 h-8 bg-slate-200"></div>
                            <div className="flex flex-col gap-3">
                              {members.length ? (
                                members.map((member) => (
                                  <div key={member.id} className="w-56 bg-slate-50 border border-slate-200 rounded-xl p-3 text-center text-sm">
                                    <div className="font-bold text-slate-700">{member.firstName} {member.lastName}</div>
                                    <div className="text-xs font-medium text-slate-500">{member.jobTitle}</div>
                                  </div>
                                ))
                              ) : (
                                <div className="w-56 bg-slate-50/50 border border-slate-200 border-dashed rounded-xl p-3 text-center text-xs font-medium text-slate-400">
                                  No other members
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
