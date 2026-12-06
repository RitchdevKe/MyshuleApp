import Link from "next/link";
import { FileText, Video, GraduationCap, MonitorPlay, Library, Eye } from "lucide-react";
import { getResourcesOverview } from "@/app/actions/resources";

const KIND_HREF: Record<string, string> = {
  MATERIAL: "/dashboard/academics/resources/materials",
  VIDEO: "/dashboard/academics/resources/videos",
  PAST_PAPER: "/dashboard/academics/resources/past-papers",
  ELEARNING: "/dashboard/academics/resources/elearning",
};

export default async function ResourcesOverviewPage() {
  const o = await getResourcesOverview();
  const tiles = [
    { kind: "MATERIAL", label: "Study Materials", value: o.counts.MATERIAL, icon: FileText, tone: "bg-blue-50 text-blue-600" },
    { kind: "VIDEO", label: "Video Lessons", value: o.counts.VIDEO, icon: Video, tone: "bg-rose-50 text-rose-600" },
    { kind: "PAST_PAPER", label: "Past Papers", value: o.counts.PAST_PAPER, icon: GraduationCap, tone: "bg-amber-50 text-amber-600" },
    { kind: "ELEARNING", label: "E-Learning Modules", value: o.counts.ELEARNING, icon: MonitorPlay, tone: "bg-emerald-50 text-emerald-600" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {tiles.map((t) => {
          const Icon = t.icon;
          return (
            <Link key={t.kind} href={KIND_HREF[t.kind]} className="bg-white/70 backdrop-blur-xl border border-white/80 rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${t.tone}`}><Icon className="w-5 h-5" /></div>
              <p className="text-2xl font-black text-slate-800">{t.value}</p>
              <p className="text-xs font-bold text-slate-500">{t.label} (published)</p>
            </Link>
          );
        })}
        <Link href="/dashboard/academics/resources/library" className="bg-white/70 backdrop-blur-xl border border-white/80 rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3 bg-indigo-50 text-indigo-600"><Library className="w-5 h-5" /></div>
          <p className="text-2xl font-black text-slate-800">{o.library.titles}</p>
          <p className="text-xs font-bold text-slate-500">Library titles · {o.library.onLoan} of {o.library.copies} copies on loan</p>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm p-6">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4">Recently Added</h3>
          {o.recent.length === 0 ? (
            <p className="text-sm font-medium text-slate-500">Nothing yet. Start with <Link href={KIND_HREF.MATERIAL} className="underline text-primary-700">study materials</Link> or <Link href={KIND_HREF.PAST_PAPER} className="underline text-primary-700">past papers</Link>.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {o.recent.map((r) => (
                <li key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <Link href={KIND_HREF[r.kind] || "#"} className="text-sm font-bold text-slate-800 hover:text-primary-700">{r.title}</Link>
                    <p className="text-xs font-bold text-slate-500">{r.label}{r.context ? ` · ${r.context}` : ""}</p>
                  </div>
                  <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap">{r.status === "DRAFT" ? "Draft · " : ""}{r.createdAt}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="bg-white/80 backdrop-blur-lg border border-slate-200/80 rounded-3xl shadow-sm p-6">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2"><Eye className="w-4 h-4 text-slate-400" /> Most Opened</h3>
          {o.popular.length === 0 ? <p className="text-sm font-medium text-slate-500">No resource has been opened yet.</p> : (
            <ul className="space-y-3">
              {o.popular.map((r) => (
                <li key={r.id} className="flex items-center justify-between">
                  <div><p className="text-sm font-bold text-slate-800">{r.title}</p><p className="text-xs font-bold text-slate-500">{r.label}{r.subject ? ` · ${r.subject}` : ""}</p></div>
                  <span className="text-xs font-black text-primary-700">{r.views} opens</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
