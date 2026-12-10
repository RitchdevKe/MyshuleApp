import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { getResourceData } from "../actions";

export const dynamic = "force-dynamic";

const HOURS_PER_SCHOOL_DAY = 10; // 07:00 - 17:00
const DAY = 86400000;

function schoolDays(from: Date, to: Date) {
  let n = 0;
  for (let t = from.getTime(); t < to.getTime(); t += DAY) {
    const dow = new Date(t + 3 * 3600000).getUTCDay(); // Nairobi weekday
    if (dow !== 0 && dow !== 6) n++;
  }
  return n;
}

export default async function UtilizationPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const sp = await searchParams;
  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const to = new Date();
  const from = new Date(to.getTime() - days * DAY);
  const data = await getResourceData({ from: from.toISOString(), to: to.toISOString() });
  const capacityHours = schoolDays(from, to) * HOURS_PER_SCHOOL_DAY;

  // Only bookings that happened (confirmed or completed) count; clipped to the period.
  const used = data.bookings.filter((b) => b.status === "CONFIRMED" || b.status === "COMPLETED");
  const stats = new Map<string, { hours: number; count: number }>();
  let cancelled = 0;
  for (const b of data.bookings) if (b.status === "CANCELLED") cancelled++;
  for (const b of used) {
    const s = Math.max(new Date(b.startTime).getTime(), from.getTime());
    const e = Math.min(new Date(b.endTime).getTime(), to.getTime());
    const cur = stats.get(b.resourceId) ?? { hours: 0, count: 0 };
    cur.hours += Math.max(0, e - s) / 3600000;
    cur.count += 1;
    stats.set(b.resourceId, cur);
  }
  const rows = [
    ...data.facilities.map((f) => ({ id: f.id, name: f.name, kind: "Facility", detail: f.type })),
    ...data.assets.map((a) => ({ id: a.id, name: a.name, kind: "Equipment", detail: a.assetTag })),
  ]
    .map((r) => {
      const s = stats.get(r.id) ?? { hours: 0, count: 0 };
      return { ...r, ...s, pct: capacityHours ? Math.min(100, (s.hours / capacityHours) * 100) : 0 };
    })
    .sort((a, b) => b.hours - a.hours);
  const totalHours = rows.reduce((n, r) => n + r.hours, 0);
  const booked = rows.filter((r) => r.count > 0);
  const avg = rows.length ? rows.reduce((n, r) => n + r.pct, 0) / rows.length : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { label: "Bookings used", value: String(used.length) },
          { label: "Hours booked", value: totalHours.toFixed(1) },
          { label: "Average utilization", value: `${avg.toFixed(1)}%` },
          { label: "Cancelled", value: String(cancelled) },
        ].map((k) => (
          <div key={k.label} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <p className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-1">{k.label}</p>
            <h3 className="text-2xl font-black text-slate-800">{k.value}</h3>
          </div>
        ))}
      </div>

      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-primary-50 text-primary-700 rounded-2xl hidden md:block"><BarChart3 className="w-6 h-6" /></div>
            <div>
              <h2 className="text-lg font-black text-slate-800">Utilization - last {days} days</h2>
              <p className="text-sm font-medium text-slate-500">
                Booked hours (confirmed + completed) against {capacityHours} available hours ({HOURS_PER_SCHOOL_DAY} h per weekday). {booked.length} of {rows.length} resources were used.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {[7, 30, 90].map((d) => (
              <Link key={d} href={`?days=${d}`} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${d === days ? "bg-primary-900 text-white border-primary-900" : "bg-white text-slate-600 border-slate-200"}`}>{d} days</Link>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Resource</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Type</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Bookings</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Hours</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider w-1/3">Utilization</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 && (
                <tr><td colSpan={5} className="py-12 text-center text-slate-400 text-sm">No facilities or equipment registered yet, so there is nothing to measure.</td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-6 text-sm font-bold text-slate-800">{r.name}<span className="block text-[11px] font-medium text-slate-400">{r.detail}</span></td>
                  <td className="py-3 px-6 text-xs font-bold text-slate-500">{r.kind}</td>
                  <td className="py-3 px-6 text-sm text-right">{r.count}</td>
                  <td className="py-3 px-6 text-sm text-right">{r.hours.toFixed(1)}</td>
                  <td className="py-3 px-6">
                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-primary-700 rounded-full" style={{ width: `${r.pct}%` }} /></div>
                      <span className="text-xs font-bold text-slate-600 w-12 text-right">{r.pct.toFixed(1)}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
