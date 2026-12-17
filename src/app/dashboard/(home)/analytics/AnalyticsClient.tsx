"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, AreaChart, Area
} from 'recharts';
import { 
  TrendingUp, Users, Wallet, GraduationCap, Calendar, 
  Filter, Download, X
} from 'lucide-react';

export default function AnalyticsClient({ initialData }: { initialData: any }) {
  const router = useRouter();

  const {
    academicYears,
    terms,
    activeYearId,
    activeTermId,
    revenue,
    billed,
    outstanding,
    heatmapData,
    population,
    popData,
    meanScoreLabel,
    perfData,
    avgAttendance,
    feeData
  } = initialData;

  const handleYearChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    router.push(`?yearId=${val || 'all'}`);
  };

  const handleTermChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    router.push(`?yearId=${activeYearId || 'all'}&termId=${val || 'all'}`);
  };

  // CSV of exactly what this page shows for the selected period.
  const handleExport = () => {
    const rows: (string | number)[][] = [
      ["Metric", "Value"],
      ["Fees billed", billed], ["Paid on invoices", revenue], ["Outstanding", outstanding],
      ["Active students", population], ["Mean score", meanScoreLabel], ["Avg attendance", avgAttendance],
      [], ["Month", "Billed", "Paid"], ...feeData.map((f: any) => [f.month, f.expected, f.collected]),
      [], ["Subject", "Mean score"], ...perfData.map((p: any) => [p.subject, p.score]),
    ];
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "analytics.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const formatCurrency = (val: number) => {
    if (val >= 1000000) return `KSh ${(val / 1000000).toFixed(1)}M`;
    if (val >= 1000) return `KSh ${(val / 1000).toFixed(1)}K`;
    return `KSh ${val}`;
  };

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-4 rounded-3xl shadow-md border-t-4 border-t-primary-900">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Executive Analytics</h1>
          <p className="text-slate-500 text-sm">Real-time school performance & financial insights.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2">
          <select 
            value={activeYearId || ""} 
            onChange={handleYearChange}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-3xl text-sm font-medium text-slate-700 outline-none focus:border-primary-500"
          >
            <option value="">All Years</option>
            {academicYears.map((y: any) => (
              <option key={y.id} value={y.id}>{y.name}</option>
            ))}
          </select>
          <select 
            value={activeTermId || ""}
            onChange={handleTermChange}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-3xl text-sm font-medium text-slate-700 outline-none focus:border-primary-500"
          >
            <option value="">All Terms</option>
            {terms.map((t: any) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <button 
            onClick={handleExport}
            className="flex items-center gap-2 px-3 py-2 bg-primary-900 text-white rounded-3xl text-sm font-bold hover:bg-secondary-500 transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-500">Fees Paid on Invoices</p>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">{formatCurrency(revenue)}</h3>
            <p className="text-xs text-slate-500 mt-1">Billed {formatCurrency(billed)} · Outstanding {formatCurrency(outstanding)}</p>
          </div>
          <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center">
            <Wallet className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-500">Student Population</p>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">{population.toLocaleString()}</h3>
          </div>
          <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-500">Mean Score</p>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">{meanScoreLabel}</h3>
          </div>
          <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center">
            <GraduationCap className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-500">Avg Attendance</p>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">{avgAttendance}</h3>
          </div>
          <div className="w-12 h-12 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center">
            <Calendar className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Finance Line Chart */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
          <h3 className="text-lg font-bold text-slate-800 mb-4">Fees Billed vs Paid (by invoice month)</h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={feeData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorCollected" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B1D14" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="#8B1D14" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorExpected" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1e293b" stopOpacity={0.1}/>
                    <stop offset="95%" stopColor="#1e293b" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" stroke="#cbd5e1" fontSize={12} />
                <YAxis stroke="#cbd5e1" fontSize={12} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="expected" name="Billed" stroke="#94a3b8" fillOpacity={1} fill="url(#colorExpected)" />
                <Area type="monotone" dataKey="collected" name="Paid" stroke="#8B1D14" fillOpacity={1} fill="url(#colorCollected)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Academic Bar Chart */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
          <h3 className="text-lg font-bold text-slate-800 mb-4">Top Subjects (Mean Score)</h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perfData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="subject" stroke="#cbd5e1" fontSize={12} />
                <YAxis stroke="#cbd5e1" fontSize={12} />
                <Tooltip cursor={{fill: '#f8fafc'}} />
                <Bar dataKey="score" fill="#3F3D99" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Population Donut Chart */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
          <h3 className="text-lg font-bold text-slate-800 mb-4">Gender Ratio</h3>
          <div className="h-64 flex items-center justify-center relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={popData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {popData.map((entry: any, index: number) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend verticalAlign="bottom" height={36}/>
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex items-center justify-center flex-col pointer-events-none mb-8">
              <span className="text-3xl font-black text-slate-800">{population.toLocaleString()}</span>
              <span className="text-xs font-semibold text-slate-400">Total</span>
            </div>
          </div>
        </div>

        {/* Mini Heatmap Placeholder */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
          <h3 className="text-lg font-bold text-slate-800 mb-4">Absentee Heat Map</h3>
          {heatmapData.length === 0 ? (
            <p className="text-sm text-slate-500 py-12 text-center">No attendance registers marked in this period.</p>
          ) : (
          <div className="grid grid-cols-5 gap-2">
            {heatmapData.map((c: any, i: number) => (
              <div key={i} title={`${c.label}: ${c.absent} absent of ${c.total}`} className="rounded-xl h-12 flex items-center justify-center text-[10px] font-bold text-slate-700 border border-slate-100"
                style={{ backgroundColor: `rgba(239, 68, 68, ${Math.min(0.85, c.rate)})` }}>
                {Math.round(c.rate * 100)}%
              </div>
            ))}
          </div>
          )}
          <p className="text-xs text-slate-400 mt-2 text-center">Latest marked registers: share of the class absent (hover for class and date)</p>
        </div>
      </div>

    </div>
  );
}
