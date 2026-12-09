"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Award, Vote, Activity, BarChart3, LayoutDashboard } from "lucide-react";
import { getLeadershipLayoutStats } from "@/app/actions/student-life/leadership";

export default function LeadershipLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const [stats, setStats] = useState([
    { label: "Active Leaders", value: "...", sub: "Holding a post", color: "from-primary-800 to-primary-900" },
    { label: "Open Positions", value: "...", sub: "Vacant posts", color: "from-emerald-600 to-teal-700" },
    { label: "Elections", value: "...", sub: "Upcoming or live", color: "from-indigo-600 to-violet-700" },
    { label: "Candidates", value: "...", sub: "In open elections", color: "from-amber-500 to-orange-600" },
  ]);

  useEffect(() => {
    let cancelled = false;
    async function loadStats() {
      try {
        const data = await getLeadershipLayoutStats();
        if (cancelled) return;
        setStats([
          { label: "Active Leaders", value: String(data.activeLeaders), sub: "Holding a post", color: "from-primary-800 to-primary-900" },
          { label: "Open Positions", value: String(data.openPositions), sub: "Vacant posts", color: "from-emerald-600 to-teal-700" },
          { label: "Elections", value: String(data.openElections), sub: "Upcoming or live", color: "from-indigo-600 to-violet-700" },
          { label: "Candidates", value: String(data.candidates), sub: "In open elections", color: "from-amber-500 to-orange-600" },
        ]);
      } catch (err) {
        console.error("Failed to load leadership stats", err);
      }
    }
    loadStats();
    // Pages dispatch this after a successful save so the header numbers stay current.
    window.addEventListener("leadership:changed", loadStats);
    return () => { cancelled = true; window.removeEventListener("leadership:changed", loadStats); };
  }, [pathname]);

  const tabs = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "positions", label: "Positions", icon: Award },
    { id: "elections", label: "Elections", icon: Vote },
    { id: "activities", label: "Activities", icon: Activity },
    { id: "reports", label: "Reports", icon: BarChart3 },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      
      {/* Contextual Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-primary-900 p-5 rounded-3xl border border-primary-800 shadow-lg shadow-primary-900/20">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight capitalize">
            Student Leadership
          </h1>
          <p className="text-sm text-primary-100 font-medium mt-1">
            Manage student council, prefects, positions, and digital elections.
          </p>
        </div>
        
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 md:mt-0 md:ml-6">
          {stats.map(s => (
            <div key={s.label} className={`bg-gradient-to-br ${s.color} rounded-2xl px-4 py-3 text-white min-w-[110px]`}>
              <p className="text-xl font-black leading-none">{s.value}</p>
              <p className="text-[10px] font-black text-white/70 mt-1 leading-tight">{s.label}</p>
              <p className="text-[9px] text-white/50 font-bold">{s.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Dynamic Tab Navigation */}
      <div className="flex space-x-2 bg-white/40 p-1.5 rounded-2xl overflow-x-auto border border-white/60 backdrop-blur-md shadow-sm hide-scrollbar">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = pathname === `/dashboard/student-life/leadership/${tab.id}`;
          return (
            <Link
              key={tab.id}
              href={`/dashboard/student-life/leadership/${tab.id}`}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl whitespace-nowrap transition-all duration-300 ${
                isActive
                  ? "bg-secondary-500 text-white shadow-md border-transparent"
                  : "bg-primary-900 text-white hover:bg-primary-800 shadow-sm border-transparent opacity-90 hover:opacity-100"
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </Link>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden min-h-[500px]">
        {children}
      </div>
    </div>
  );
}
