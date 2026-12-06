"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Users, FileText, CheckSquare, ClipboardList, CalendarPlus, MapPin } from "lucide-react";

type Data = {
  teachers: { id: string; name: string }[];
  selectedStaffId: string | null;
  isMe: boolean;
  termName: string | null;
  weekday: number;
  today: { id: string; time: string; period: string; subject: string; stream: string; streamId: string; room: string }[];
  classes: { id: string; subject: string; stream: string; streamId: string; students: number }[];
  counts: { plansPending: number; plansDraft: number; assignmentsOpen: number; toGrade: number };
};

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default function WorkspaceClient({ data }: { data: Data }) {
  const router = useRouter();
  const name = data.teachers.find((t) => t.id === data.selectedStaffId)?.name;

  if (!data.selectedStaffId) {
    return <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 text-sm font-bold text-amber-800">No active staff yet. Add teachers in HR first.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl px-5 py-4 shadow-sm">
        <div>
          <h2 className="text-lg font-black text-slate-800">{data.isMe ? "My teaching day" : `${name}'s teaching day`}</h2>
          <p className="text-xs font-bold text-slate-500">{DAY_NAMES[data.weekday]} · {data.termName ? `${data.termName} timetable` : "No active term"}</p>
        </div>
        <select
          aria-label="Teacher"
          value={data.selectedStaffId}
          onChange={(e) => router.push(`/dashboard/academics/teaching?staffId=${e.target.value}`)}
          className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl"
        >
          {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Lessons Today", value: data.today.length, icon: Clock, href: "/dashboard/timetable" },
          { label: "Plans Awaiting Review", value: data.counts.plansPending, icon: CalendarPlus, href: "/dashboard/academics/teaching/lesson-planning" },
          { label: "Open Assignments", value: data.counts.assignmentsOpen, icon: FileText, href: "/dashboard/academics/teaching/assignments" },
          { label: "Submissions to Mark", value: data.counts.toGrade, icon: CheckSquare, href: "/dashboard/academics/teaching/assignments" },
        ].map((c) => {
          const Icon = c.icon;
          return (
            <Link key={c.label} href={c.href} className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-700 flex items-center justify-center"><Icon className="w-5 h-5" /></div>
              <div>
                <p className="text-2xl font-black text-slate-800 leading-tight">{c.value}</p>
                <p className="text-xs font-bold text-slate-500">{c.label}</p>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm p-6">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4">Today&apos;s Schedule</h3>
          {data.today.length === 0 ? (
            <p className="text-sm font-medium text-slate-500">
              No timetabled lessons today. {data.weekday > 5 ? "It's the weekend." : <>Lessons appear here once they are added in <Link href="/dashboard/academics/scheduling/timetables" className="underline text-primary-700">Scheduling &gt; Timetables</Link>.</>}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.today.map((l) => (
                <div key={l.id} className="bg-white border border-emerald-200 p-4 rounded-2xl shadow-sm relative overflow-hidden">
                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-emerald-500"></div>
                  <div className="text-xs font-black text-slate-500 mb-1">{l.period} · {l.time}</div>
                  <h4 className="font-bold text-slate-800">{l.stream} · {l.subject}</h4>
                  <div className="flex items-center justify-between mt-2">
                    <p className="text-xs text-emerald-600 font-bold flex items-center gap-1">{l.room ? <><MapPin className="w-3 h-3" />{l.room}</> : "No room set"}</p>
                    <Link href={`/dashboard/student-life/attendance/daily?streamId=${l.streamId}`} className="text-[10px] font-black uppercase tracking-wider text-primary-600 hover:text-secondary-500">Roll call</Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm p-6">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2"><Users className="w-4 h-4" /> {data.isMe ? "My Classes" : "Classes"}</h3>
          {data.classes.length === 0 ? (
            <p className="text-sm font-medium text-slate-500">No subject allocations this year. <Link href="/dashboard/academics/teaching/allocation" className="underline text-primary-700">Allocate subjects</Link>.</p>
          ) : (
            <ul className="space-y-2">
              {data.classes.map((c) => (
                <li key={c.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-white">
                  <div>
                    <p className="text-sm font-bold text-slate-800">{c.subject}</p>
                    <p className="text-xs font-bold text-slate-500">{c.stream} · {c.students} students</p>
                  </div>
                  <Link href={`/dashboard/student-life/attendance/daily?streamId=${c.streamId}`} className="text-[10px] font-black uppercase tracking-wider text-primary-600">Class</Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Link href="/dashboard/academics/teaching/lesson-planning" className="text-center px-3 py-2 text-xs font-black text-white bg-primary-900 rounded-xl">Lesson Plans{data.counts.plansDraft ? ` (${data.counts.plansDraft} drafts)` : ""}</Link>
            <Link href="/dashboard/academics/teaching/records" className="text-center px-3 py-2 text-xs font-black text-primary-900 bg-primary-50 border border-primary-100 rounded-xl flex items-center justify-center gap-1"><ClipboardList className="w-3.5 h-3.5" /> Records</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
