"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, ShieldCheck, AlertTriangle, Info, ExternalLink } from "lucide-react";

type Doc = {
  id: string; name: string; issuer: string; issueDate: string; expiryDate: string | null; status: string;
  staff: { id: string; firstName: string; lastName: string; employeeNumber: string };
};

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-");

export default function DocumentsClient({ docs }: { docs: Doc[] }) {
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return docs.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.issuer.toLowerCase().includes(q) ||
        `${d.staff.firstName} ${d.staff.lastName}`.toLowerCase().includes(q) ||
        d.staff.employeeNumber.toLowerCase().includes(q),
    );
  }, [docs, searchQuery]);

  const now = Date.now();
  const expired = docs.filter((d) => d.expiryDate && new Date(d.expiryDate).getTime() < now).length;
  const expiring = docs.filter((d) => d.expiryDate && new Date(d.expiryDate).getTime() >= now && new Date(d.expiryDate).getTime() <= now + 60 * 86400000).length;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 p-4 rounded-2xl bg-blue-50 border border-blue-200 text-sm text-blue-800">
        <Info className="w-5 h-5 shrink-0 mt-0.5" />
        <p>
          Staff certifications recorded under <Link className="font-bold underline" href="/dashboard/human-resources/training">Training &amp; Dev.</Link> are listed here.
          Uploading ID copies, KRA PIN certificates and background checks is not available yet (needs a staff document store).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          { label: "Certifications on file", value: docs.length, icon: ShieldCheck, cls: "bg-indigo-50 text-indigo-600" },
          { label: "Expiring in 60 days", value: expiring, icon: AlertTriangle, cls: "bg-amber-50 text-amber-600" },
          { label: "Expired", value: expired, icon: AlertTriangle, cls: "bg-red-50 text-red-600" },
        ].map((c) => (
          <div key={c.label} className="bg-white/80 border border-slate-200/80 rounded-3xl p-6 shadow-sm flex items-center gap-4">
            <div className={`p-3 rounded-2xl ${c.cls}`}><c.icon className="w-6 h-6" /></div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{c.label}</p>
              <p className="text-2xl font-black text-slate-800">{c.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by document, issuer or staff..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900"
            />
          </div>
          <Link href="/dashboard/human-resources/training" className="inline-flex items-center gap-2 px-4 py-2 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm">
            <ExternalLink className="w-4 h-4" /> Manage certifications
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50/50">
                {["Document", "Staff", "Issuer", "Issued", "Expires", "Status"].map((h) => (
                  <th key={h} className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((d) => {
                const isExpired = d.expiryDate && new Date(d.expiryDate).getTime() < now;
                return (
                  <tr key={d.id} className="hover:bg-slate-50/50">
                    <td className="py-4 px-6 font-bold text-slate-800 text-sm">{d.name}</td>
                    <td className="py-4 px-6 text-sm text-slate-700">{d.staff.firstName} {d.staff.lastName} <span className="text-xs text-slate-400">({d.staff.employeeNumber})</span></td>
                    <td className="py-4 px-6 text-sm text-slate-600">{d.issuer}</td>
                    <td className="py-4 px-6 text-sm text-slate-600">{fmt(d.issueDate)}</td>
                    <td className="py-4 px-6 text-sm text-slate-600">{d.expiryDate ? fmt(d.expiryDate) : "No expiry"}</td>
                    <td className="py-4 px-6">
                      <span className={`px-3 py-1 text-xs font-bold rounded-lg ${isExpired ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-600"}`}>{isExpired ? "Expired" : d.status}</span>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">{docs.length ? "No documents match your search." : "No staff certifications recorded yet."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
