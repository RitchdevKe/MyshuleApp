import Link from "next/link";
import { Users, Activity, Star, Map, ChevronRight, UserPlus, Trophy } from "lucide-react";
import { getActivitiesOverview } from "@/app/actions/student-life/activities";

export default async function ActivitiesOverview() {
  const { stats, upcoming, recentMembers, biggest } = await getActivitiesOverview();
  const rate = stats.activeStudents ? Math.round((stats.participants / stats.activeStudents) * 100) : 0;

  const kpis = [
    { label: "Clubs", value: stats.clubs, icon: Users, cls: "from-indigo-500/10 to-indigo-600/5 border-indigo-200/60 text-indigo-700", href: "clubs" },
    { label: "Sports Teams", value: stats.sports, icon: Activity, cls: "from-emerald-500/10 to-emerald-600/5 border-emerald-200/60 text-emerald-700", href: "sports" },
    { label: "Memberships", value: stats.memberships, icon: Star, cls: "from-slate-100/60 to-white border-slate-200 text-slate-800", href: "participation" },
    { label: `Participation (${stats.participants}/${stats.activeStudents})`, value: `${rate}%`, icon: Trophy, cls: "from-amber-500/10 to-amber-600/5 border-amber-200/60 text-amber-700", href: "participation" },
  ];

  return (
    <div className="p-8 space-y-8 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px]">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        {kpis.map((k) => (
          <Link
            key={k.label}
            href={`/dashboard/student-life/activities/${k.href}`}
            className={`p-6 bg-gradient-to-br border rounded-3xl shadow-sm hover:shadow-md transition-all ${k.cls}`}
          >
            <k.icon className="w-5 h-5 mb-3 opacity-70" />
            <div className="text-4xl font-black">{k.value}</div>
            <div className="text-xs font-bold uppercase tracking-wider mt-1 opacity-70">{k.label}</div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-white/60 border border-white rounded-3xl p-6 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">Upcoming Events & Trips</h3>
            <Link href="/dashboard/student-life/activities/events" className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1">
              All events <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No upcoming events. Plan one on the Events &amp; Trips tab.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {upcoming.map((e) => (
                <div key={e.id} className="p-4 bg-white border border-slate-100 rounded-2xl flex gap-3">
                  <div className="w-12 shrink-0 text-center bg-violet-50 border border-violet-100 rounded-xl py-1.5">
                    <div className="text-[10px] font-black uppercase text-violet-500">{new Date(e.date).toLocaleDateString(undefined, { month: "short" })}</div>
                    <div className="text-lg font-black text-violet-700 leading-none">{new Date(e.date).getDate()}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 truncate">{e.title}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {[e.startTime, e.location, e.audience].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white/60 border border-white rounded-3xl p-6 shadow-sm">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4">Largest Groups</h3>
          {biggest.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No clubs or teams yet.</p>
          ) : (
            <ul className="space-y-3">
              {biggest.map((b) => (
                <li key={b.id} className="flex justify-between items-center text-sm">
                  <span className="flex items-center gap-2 min-w-0">
                    {b.activityType === "SPORT" ? <Activity className="w-4 h-4 text-emerald-500 shrink-0" /> : <Users className="w-4 h-4 text-indigo-500 shrink-0" />}
                    <span className="font-bold text-slate-700 truncate">{b.name}</span>
                  </span>
                  <span className="text-xs font-black text-slate-500">{b.members}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="bg-white/60 border border-white rounded-3xl p-6 shadow-sm">
        <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2">
          <UserPlus className="w-4 h-4" /> Recently Joined
        </h3>
        {recentMembers.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No memberships yet. Add members from the Clubs or Sports tab.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recentMembers.map((m) => (
              <li key={m.id} className="py-2 flex justify-between text-sm">
                <span>
                  <span className="font-bold text-slate-700">{m.student}</span>
                  <span className="text-slate-500"> joined {m.activity}{m.role !== "MEMBER" ? ` as ${m.role.toLowerCase()}` : ""}</span>
                </span>
                <span className="text-xs text-slate-400">{new Date(m.joinedDate).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-slate-400 flex items-center gap-1">
        <Map className="w-3.5 h-3.5" /> Events and trips here are shared with the school calendar (Academics &gt; Scheduling).
      </p>
    </div>
  );
}
