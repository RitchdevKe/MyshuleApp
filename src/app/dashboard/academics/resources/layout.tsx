"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderOpen, Library, FileText, MonitorPlay, Video, GraduationCap, Settings, Download, BookOpen } from "lucide-react";
import { getResourcesLayoutStats } from "@/app/actions/academic";
import { exportResourceCatalogue } from "@/app/actions/resources";

const TABS = [
  { name: "Overview", href: "/dashboard/academics/resources", icon: BookOpen, desc: "Resources overview" },
  { name: "School Library", href: "/dashboard/academics/resources/library", icon: Library, desc: "Books & availability" },
  { name: "Study Materials", href: "/dashboard/academics/resources/materials", icon: FileText, desc: "Notes & handouts" },
  { name: "E-Learning", href: "/dashboard/academics/resources/elearning", icon: MonitorPlay, desc: "Interactive modules" },
  { name: "Video Hub", href: "/dashboard/academics/resources/videos", icon: Video, desc: "Recorded lessons" },
  { name: "Past Papers", href: "/dashboard/academics/resources/past-papers", icon: GraduationCap, desc: "Revision tests" },
];

export default function ResourcesLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const [stats, setStats] = useState([
    { label: "Published Resources", value: "...", sub: "Notes, videos, papers", color: "from-primary-800 to-primary-900" },
    { label: "Times Opened", value: "...", sub: "All resources", color: "from-emerald-600 to-teal-700" },
    { label: "Video Hours", value: "...", sub: "Published lessons", color: "from-indigo-600 to-violet-700" },
    { label: "New Additions", value: "...", sub: "Last 7 days", color: "from-amber-500 to-orange-600" },
  ]);

  useEffect(() => {
    async function loadStats() {
      try {
        const data = await getResourcesLayoutStats();
        setStats([
          { label: "Published Resources", value: data.totalMaterials.toLocaleString(), sub: "Notes, videos, papers", color: "from-primary-800 to-primary-900" },
          { label: "Times Opened", value: data.totalViews.toLocaleString(), sub: "All resources", color: "from-emerald-600 to-teal-700" },
          { label: "Video Hours", value: data.videoHours.toString(), sub: "Published lessons", color: "from-indigo-600 to-violet-700" },
          { label: "New Additions", value: data.newAdditions.toString(), sub: "Last 7 days", color: "from-amber-500 to-orange-600" },
        ]);
      } catch (err) {
        console.error("Failed to load resources stats", err);
      }
    }
    loadStats();
  }, [pathname]);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const rows = await exportResourceCatalogue();
      if (rows.length === 0) { setExportError("No resources to export yet."); return; }
      const header = ["Type", "Title", "Subject", "Class", "Format", "Link", "Status", "Times opened", "Added"];
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines = [header, ...rows.map((r) => [r.type, r.title, r.subject, r.className, r.format, r.url, r.status, r.views, r.createdAt])];
      const blob = new Blob([lines.map((l) => l.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `resource-catalogue-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError("Could not export the catalogue. Try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-16">
      {/* ── Hero Banner ── */}
      <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-primary-900 via-primary-800 to-primary-700 shadow-2xl shadow-primary-900/40">
        <div className="absolute -top-10 -right-10 w-52 h-52 rounded-full bg-secondary-500/20 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-20 w-36 h-36 rounded-full bg-white/5 blur-2xl pointer-events-none" />
        <div className="absolute top-4 left-1/2 w-24 h-24 rounded-full bg-secondary-500/10 blur-2xl pointer-events-none" />

        <div className="relative z-10 px-6 py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 bg-secondary-500 rounded-xl flex items-center justify-center shadow-md">
                <FolderOpen className="w-4 h-4 text-white" />
              </div>
              <span className="text-xs font-black text-white/60 uppercase tracking-widest">Academics</span>
            </div>
            <h1 className="text-3xl font-black text-white tracking-tight">Resources</h1>
            <p className="text-sm text-white/60 font-medium mt-1">Manage study materials, e-learning content, and revision papers.</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
            {stats.map(s => (
              <div key={s.label} className={`bg-gradient-to-br ${s.color} rounded-2xl px-4 py-3 text-white min-w-[110px]`}>
                <p className="text-xl font-black leading-none">{s.value}</p>
                <p className="text-[10px] font-black text-white/70 mt-1 leading-tight">{s.label}</p>
                <p className="text-[9px] text-white/50 font-bold">{s.sub}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 px-6 pb-4 flex flex-wrap items-center gap-3">
          <Link href="/dashboard/operations/library/catalogue" className="flex items-center gap-2 px-4 py-2 text-xs font-black text-white bg-secondary-500 hover:bg-secondary-600 rounded-xl shadow-md shadow-secondary-500/30 hover:-translate-y-0.5 transition-all">
            <Settings className="w-3.5 h-3.5" /> Manage Library
          </Link>
          <button onClick={handleExport} disabled={exporting} className="flex items-center gap-2 px-4 py-2 text-xs font-black text-white/80 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl transition-all disabled:opacity-50">
            <Download className="w-3.5 h-3.5" /> {exporting ? "Exporting..." : "Export Catalogue"}
          </button>
          {exportError && <span role="alert" className="text-xs font-bold text-amber-200">{exportError}</span>}
        </div>
      </div>

      {/* ── Tab Navigation ── */}
      <div className="flex gap-2 overflow-x-auto hide-scrollbar">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = pathname === tab.href || pathname.startsWith(tab.href + "/");
          return (
            <Link
              key={tab.name}
              href={tab.href}
              className={`flex items-center gap-2.5 px-5 py-3 rounded-2xl whitespace-nowrap transition-all duration-200 font-black text-sm flex-shrink-0 shadow-sm ${
                isActive
                  ? "bg-secondary-500 text-white shadow-secondary-500/30 shadow-md"
                  : "bg-primary-900 text-white/80 hover:bg-primary-800"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.name}</span>
              {isActive && (
                <span className="text-[10px] font-bold text-white/70 hidden sm:block">— {tab.desc}</span>
              )}
            </Link>
          );
        })}
      </div>

      {/* ── Page Content ── */}
      <div>{children}</div>
    </div>
  );
}
