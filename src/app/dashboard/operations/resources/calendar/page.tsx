import Link from "next/link";
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import { getResourceData } from "../actions";

export const dynamic = "force-dynamic";

// Kenya is UTC+3 all year (no DST): school days are computed in that zone.
const TZ = "Africa/Nairobi";
const OFFSET_MS = 3 * 3600000;
const DAY = 86400000;

/** UTC instant of 00:00 Nairobi time on the Monday of the week containing `d`. */
function weekStart(d: Date) {
  const local = new Date(d.getTime() + OFFSET_MS);
  const dow = (local.getUTCDay() + 6) % 7; // Monday = 0
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - dow * DAY;
  return new Date(midnight - OFFSET_MS);
}
const ymd = (d: Date) => new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-KE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const color: Record<string, string> = {
  CONFIRMED: "border-emerald-300 bg-emerald-50",
  PENDING: "border-amber-300 bg-amber-50",
  COMPLETED: "border-blue-200 bg-blue-50",
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ week?: string; type?: string }> }) {
  const sp = await searchParams;
  const parsed = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? new Date(`${sp.week}T12:00:00+03:00`) : new Date();
  const start = weekStart(Number.isNaN(parsed.getTime()) ? new Date() : parsed);
  const end = new Date(start.getTime() + 7 * DAY);
  const type = sp.type === "FACILITY" || sp.type === "EQUIPMENT" ? sp.type : "ALL";
  const data = await getResourceData({ from: start.toISOString(), to: end.toISOString() });
  const bookings = data.bookings.filter((b) => b.status !== "CANCELLED" && (type === "ALL" || b.kind === type));

  const days = Array.from({ length: 7 }, (_, i) => {
    const dayStart = new Date(start.getTime() + i * DAY);
    const dayEnd = new Date(dayStart.getTime() + DAY);
    return {
      key: ymd(dayStart),
      label: dayStart.toLocaleDateString("en-KE", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }),
      isToday: ymd(dayStart) === ymd(new Date()),
      items: bookings.filter((b) => new Date(b.startTime) < dayEnd && new Date(b.endTime) > dayStart),
    };
  });
  const prev = ymd(new Date(start.getTime() - 7 * DAY));
  const next = ymd(new Date(start.getTime() + 7 * DAY));
  const q = (week: string, t = type) => `?week=${week}${t !== "ALL" ? `&type=${t}` : ""}`;
  const rangeLabel = `${start.toLocaleDateString("en-KE", { timeZone: TZ, day: "numeric", month: "short" })} - ${new Date(end.getTime() - 1).toLocaleDateString("en-KE", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
      <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-primary-50 text-primary-700 rounded-2xl hidden md:block"><Calendar className="w-6 h-6" /></div>
          <div>
            <h2 className="text-lg font-black text-slate-800">Resource Calendar</h2>
            <p className="text-sm font-medium text-slate-500">{rangeLabel} - {bookings.length} booking{bookings.length === 1 ? "" : "s"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(["ALL", "FACILITY", "EQUIPMENT"] as const).map((t) => (
            <Link key={t} href={q(ymd(start), t)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${type === t ? "bg-primary-900 text-white border-primary-900" : "bg-white text-slate-600 border-slate-200"}`}>
              {t === "ALL" ? "All" : t === "FACILITY" ? "Facilities" : "Equipment"}
            </Link>
          ))}
          <Link href={q(prev)} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50" aria-label="Previous week"><ChevronLeft className="w-4 h-4" /></Link>
          <Link href={q(ymd(new Date()))} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold hover:bg-slate-50">This week</Link>
          <Link href={q(next)} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50" aria-label="Next week"><ChevronRight className="w-4 h-4" /></Link>
          <Link href="/dashboard/operations/resources/bookings" className="px-3 py-1.5 rounded-lg bg-primary-900 text-white text-xs font-bold">New booking</Link>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-slate-100">
        {days.map((d) => (
          <div key={d.key} className={`min-h-[220px] p-3 ${d.isToday ? "bg-primary-50/40" : ""}`}>
            <p className={`text-xs font-black uppercase tracking-wider mb-2 ${d.isToday ? "text-primary-700" : "text-slate-500"}`}>{d.label}</p>
            {d.items.length === 0 && <p className="text-xs text-slate-300">Free</p>}
            <div className="space-y-2">
              {d.items.map((b) => (
                <div key={b.id} className={`rounded-lg border-l-4 px-2 py-1.5 ${color[b.status] ?? "border-slate-200 bg-slate-50"}`}>
                  <p className="text-[11px] font-bold text-slate-500">{time(b.startTime)} - {time(b.endTime)}</p>
                  <p className="text-xs font-black text-slate-800 leading-tight">{b.resourceName}</p>
                  <p className="text-[11px] text-slate-600 leading-tight">{b.title}{b.bookedFor ? ` - ${b.bookedFor}` : ""}</p>
                  {b.status === "PENDING" && <p className="text-[10px] font-bold text-amber-700">Pending</p>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
