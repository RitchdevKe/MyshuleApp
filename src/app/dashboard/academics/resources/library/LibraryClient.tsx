"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Book, BookOpen, Library, Settings2 } from "lucide-react";

type BookRow = { id: string; title: string; author: string; isbn: string; category: string; copies: number; onLoan: number; available: number; status: string };

const PAGE_SIZE = 15;

/** Teachers' view of the school library. Books are added and issued in Operations > Library. */
export default function LibraryClient({ books }: { books: BookRow[] }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [page, setPage] = useState(1);
  const categories = useMemo(() => Array.from(new Set(books.map((b) => b.category))).sort(), [books]);
  const q = search.trim().toLowerCase();
  const filtered = books.filter((b) =>
    (category === "ALL" || b.category === category) &&
    (!onlyAvailable || b.available > 0) &&
    (!q || [b.title, b.author, b.isbn].some((v) => v.toLowerCase().includes(q)))
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const copies = books.reduce((n, b) => n + b.copies, 0);
  const onLoan = books.reduce((n, b) => n + b.onLoan, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Titles", value: books.length, icon: Library },
          { label: "Copies", value: copies, icon: Book },
          { label: "On Loan", value: onLoan, icon: BookOpen },
          { label: "Available Copies", value: copies - onLoan, icon: Book },
        ].map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-2xl p-4 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-700 flex items-center justify-center"><Icon className="w-5 h-5" /></div>
              <div><p className="text-2xl font-black text-slate-800 leading-tight">{c.value}</p><p className="text-xs font-bold text-slate-500">{c.label}</p></div>
            </div>
          );
        })}
      </div>

      <div className="bg-white/60 backdrop-blur-xl border border-white/80 rounded-3xl shadow-lg overflow-hidden flex flex-col min-h-[420px]">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/80">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search title, author or ISBN..." aria-label="Search library" className="pl-9 pr-4 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl w-64" />
            </div>
            <select aria-label="Category filter" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="px-3 py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl">
              <option value="ALL">All categories</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-600"><input type="checkbox" checked={onlyAvailable} onChange={(e) => { setOnlyAvailable(e.target.checked); setPage(1); }} className="w-4 h-4" /> Available only</label>
          </div>
          <Link href="/dashboard/operations/library/catalogue" className="flex items-center gap-2 px-4 py-2 text-sm font-black text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-md"><Settings2 className="w-4 h-4" /> Manage in Library</Link>
        </div>
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-gradient-to-r from-primary-900 to-primary-800 text-white">
              <tr>{["Title", "Author", "Category", "ISBN", "Availability"].map((h) => <th key={h} className="px-5 py-3.5 text-[11px] font-black uppercase tracking-wider">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((b) => (
                <tr key={b.id} className="hover:bg-primary-50/40">
                  <td className="px-5 py-3 font-bold text-slate-800">{b.title}</td>
                  <td className="px-5 py-3 font-semibold">{b.author}</td>
                  <td className="px-5 py-3 font-semibold">{b.category}</td>
                  <td className="px-5 py-3 font-semibold">{b.isbn || "—"}</td>
                  <td className="px-5 py-3"><span className={`inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold border ${b.available > 0 ? "bg-emerald-100 text-emerald-700 border-emerald-200" : "bg-amber-100 text-amber-700 border-amber-200"}`}>{b.available} of {b.copies} available</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-16 text-center text-sm font-bold text-slate-500">{books.length ? "No books match these filters." : "The library catalogue is empty. Books are added in Operations > Library."}</p>}
        </div>
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60">
          <span className="font-bold">Showing {rows.length} of {filtered.length} · Page {currentPage} of {pageCount}</span>
          <div className="flex gap-1">
            <button onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">Prev</button>
            <button onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg font-bold disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>
    </div>
  );
}
