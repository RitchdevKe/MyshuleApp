"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clock, CalendarOff, Activity, FileClock, Plus } from "lucide-react";
import { getAttendanceLayoutStats } from "@/app/actions/hr/attendance-leave";
import { AL_CHANGED } from "./_lib/shared";

type Stats = Awaited<ReturnType<typeof getAttendanceLayoutStats>>;

export default function AttendanceLeaveLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [stats, setStats] = useState<Stats | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener(AL_CHANGED, on);
    return () => window.removeEventListener(AL_CHANGED, on);
  }, []);

  useEffect(() => {
    let live = true;
    getAttendanceLayoutStats()
      .then((d) => { if (live) setStats(d); })
      .catch((err) => console.error("Failed to load attendance & leave stats", err));
    return () => { live = false; };
  }, [pathname, tick]);

  const tabs = [
    { name: "Attendance", icon: Clock, href: "/dashboard/human-resources/attendance-leave/attendance" },
    { name: "Leave Requests", icon: CalendarOff, href: "/dashboard/human-resources/attendance-leave/leave-requests" },
    { name: "Leave Balances", icon: Activity, href: "/dashboard/human-resources/attendance-leave/leave-balances" },
    { name: "Timesheets", icon: FileClock, href: "/dashboard/human-resources/attendance-leave/timesheets" },
  ];

  const cards = [
    { label: "Present Today", value: stats?.presentToday, color: "from-emerald-600 to-teal-700" },
    { label: "On Leave Today", value: stats?.onLeave, color: "from-amber-500 to-orange-600" },
    { label: "Pending Leave", value: stats?.pendingRequests, color: "from-primary-700 to-primary-800" },
    { label: "Timesheets to Approve", value: stats?.timesheetsDue, color: "from-indigo-600 to-violet-700" },
  ];

  return (
    <div className="space-y-6 pb-8">
      <div className="bg-primary-900 rounded-3xl p-5 shadow-lg border border-primary-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-white tracking-tight">Attendance & Leave</h1>
            <p className="text-sm text-primary-200 font-medium mt-1">Track employee attendance, manage leave requests, and monitor timesheets.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {cards.map((c) => (
                <div key={c.label} className={`bg-gradient-to-br ${c.color} rounded-2xl px-4 py-3 text-white min-w-[110px]`}>
                  <p className="text-xl font-black leading-none">{c.value ?? "..."}</p>
                  <p className="text-[10px] font-black text-white/70 mt-1 leading-tight">{c.label}</p>
                </div>
              ))}
            </div>
            <Link
              href="/dashboard/human-resources/attendance-leave/attendance"
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-secondary-500 hover:bg-secondary-600 text-white rounded-xl font-bold text-sm transition-all shadow-sm whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Log Attendance
            </Link>
          </div>
        </div>

        <div className="flex space-x-2 mt-6 overflow-x-auto hide-scrollbar">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.name}
                href={tab.href}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl whitespace-nowrap transition-all duration-300 ${
                  isActive ? "bg-white text-primary-900 shadow-sm" : "bg-primary-800/50 text-primary-100 hover:bg-primary-800 border border-transparent"
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? "text-primary-900" : "text-primary-100"}`} />
                {tab.name}
              </Link>
            );
          })}
        </div>
      </div>

      <div>{children}</div>
    </div>
  );
}
