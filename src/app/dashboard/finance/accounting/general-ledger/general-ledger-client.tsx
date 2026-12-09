"use client";

import React, { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Download, ChevronDown, UploadCloud, X } from "lucide-react";
import { exportLedgerCsv, moveOverpaymentsToAdvance, postUnpostedDocuments } from "./actions";

export type GlLine = {
  id: string;
  date: string;
  entryNumber: string;
  description: string;
  sourceType: string | null;
  sourceLabel: string | null;
  postedBy: string;
  debit: number;
  credit: number;
  balance: number;
};

type Props = {
  accounts: { id: string; accountCode: string; accountName: string; accountType: string }[];
  summary: { id: string; code: string; name: string; type: string; debit: number; credit: number; closing: number }[];
  selected: { id: string; code: string; name: string; type: string } | null;
  lines: GlLine[];
  opening: number;
  closing: number;
  filters: { from: string; to: string; page: number; pageSize: number; total: number };
  unposted: { invoices: number; payments: number; refunds: number };
};

const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SOURCE: Record<string, string> = { INVOICE: "Invoice", PAYMENT: "Receipt", REFUND: "Refund", MANUAL: "Manual journal" };

export default function GeneralLedgerClient({ accounts, summary, selected, lines, opening, closing, filters, unposted }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(unposted);
  React.useEffect(() => setRemaining(unposted), [unposted]);
  const unpostedTotal = remaining.invoices + remaining.payments + remaining.refunds;

  const go = (patch: Partial<{ account: string; from: string; to: string; page: number }>) => {
    const next = { account: selected?.id ?? "all", from: filters.from, to: filters.to, page: 1, ...patch };
    const p = new URLSearchParams();
    if (next.account !== "all") p.set("account", next.account);
    if (next.from) p.set("from", next.from);
    if (next.to) p.set("to", next.to);
    if (next.page > 1) p.set("page", String(next.page));
    router.push(`${pathname}${p.toString() ? `?${p}` : ""}`);
  };

  const exportCsv = async () => {
    setBusy("export");
    const res = await exportLedgerCsv(selected?.id ?? "all", filters.from || undefined, filters.to || undefined);
    setBusy(null);
    if (!res.success) return setNotice({ ok: false, text: res.error });
    const url = URL.createObjectURL(new Blob([res.csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = res.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const postUnposted = async () => {
    if (!window.confirm(`Post ${unpostedTotal} unposted document(s) to the ledger? Documents that already have a posting are skipped.`)) return;
    setBusy("post");
    setNotice(null);
    const totals = { invoices: 0, payments: 0, refunds: 0 };
    const failed: { doc: string; error: string }[] = [];
    try {
      for (let round = 0; round < 200; round++) {
        setProgress(`Posting... ${totals.invoices} invoices, ${totals.payments} receipts, ${totals.refunds} refunds so far`);
        const res = await postUnpostedDocuments(failed.map((f) => f.doc));
        if (!res.success) {
          setNotice({ ok: false, text: res.error });
          break;
        }
        totals.invoices += res.posted.invoices;
        totals.payments += res.posted.payments;
        totals.refunds += res.posted.refunds;
        failed.push(...res.failed);
        setRemaining(res.remaining);
        const left = res.remaining.invoices + res.remaining.payments + res.remaining.refunds;
        const did = res.posted.invoices + res.posted.payments + res.posted.refunds + res.failed.length;
        if (left - failed.length <= 0 || did === 0) {
          setNotice({
            ok: failed.length === 0,
            text:
              `Posted ${totals.invoices} invoices, ${totals.payments} receipts and ${totals.refunds} refunds.` +
              (failed.length ? ` ${failed.length} could not be posted: ${failed.slice(0, 3).map((f) => f.error).join("; ")}${failed.length > 3 ? "..." : ""}` : " Nothing left to post."),
          });
          break;
        }
      }
    } catch {
      setNotice({ ok: false, text: `Stopped after posting ${totals.invoices + totals.payments + totals.refunds} documents. Run it again to continue.` });
    } finally {
      setProgress(null);
      setBusy(null);
      router.refresh();
    }
  };

  const moveOverpayments = async () => {
    if (!window.confirm("Move money received beyond what is owed from Fees Receivable to Fees Received in Advance? Only the change since the last run is posted.")) return;
    setBusy("reclass");
    setNotice(null);
    try {
      const res = await moveOverpaymentsToAdvance();
      if (!res.success) return setNotice({ ok: false, text: res.error });
      setNotice({
        ok: true,
        text: res.posted
          ? `Posted ${res.posted} reclassification journal(s); net KSh ${res.net.toLocaleString("en-KE", { minimumFractionDigits: 2 })} moved to Fees in Advance.`
          : "Nothing to move: Fees in Advance already matches the overpayments.",
      });
    } catch {
      setNotice({ ok: false, text: "Could not reach the server. Try again." });
    } finally {
      setBusy(null);
      router.refresh();
    }
  };

  const pages = Math.max(1, Math.ceil(filters.total / filters.pageSize));

  return (
    <div className="space-y-6">
      {(unpostedTotal > 0 || busy === "post") && (
        <div className="bg-amber-50 border border-amber-200 rounded-3xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="font-black text-amber-900">Documents not yet in the ledger</p>
            <p className="text-sm text-amber-800">
              {remaining.invoices} invoices, {remaining.payments} receipts and {remaining.refunds} refunds have no journal posting.
              {progress && <span className="block font-semibold mt-1">{progress}</span>}
            </p>
          </div>
          <button onClick={postUnposted} disabled={!!busy} className="flex items-center gap-2 px-4 py-3 bg-amber-600 text-white rounded-xl font-bold text-sm hover:bg-amber-700 disabled:opacity-60">
            <UploadCloud className="w-4 h-4" /> {busy === "post" ? "Posting..." : "Post unposted documents"}
          </button>
        </div>
      )}

      {notice && (
        <div className={`px-4 py-3 rounded-xl text-sm font-semibold flex justify-between gap-4 ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-5 flex flex-col lg:flex-row gap-4 items-end justify-between">
        <div className="flex-1 flex flex-col sm:flex-row gap-4 w-full items-end">
          <div className="relative flex-1 min-w-[250px]">
            <label className="text-xs font-bold text-slate-500">Account</label>
            <select
              name="account"
              className="w-full appearance-none pl-4 pr-10 py-3 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 shadow-sm"
              value={selected?.id ?? "all"}
              onChange={(e) => go({ account: e.target.value })}
            >
              <option value="all">All accounts (summary)</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.accountCode} - {a.accountName}</option>)}
            </select>
            <ChevronDown className="w-5 h-5 absolute right-4 bottom-3 text-slate-400 pointer-events-none" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-500">From</label>
            <input name="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="block px-3 py-2.5 border border-slate-200 rounded-xl text-sm" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-500">To</label>
            <input name="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="block px-3 py-2.5 border border-slate-200 rounded-xl text-sm" />
          </div>
          <button onClick={() => (from && to && from > to ? setNotice({ ok: false, text: "The start date must be before the end date." }) : go({ from, to }))} className="px-4 py-3 bg-primary-900 text-white rounded-xl font-bold text-sm">Apply</button>
          {(filters.from || filters.to) && <button onClick={() => { setFrom(""); setTo(""); go({ from: "", to: "" }); }} className="px-3 py-3 text-sm font-bold text-slate-500">Clear</button>}
        </div>
        <button onClick={exportCsv} disabled={busy === "export"} className="flex items-center justify-center gap-2 px-4 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold text-sm hover:bg-slate-50 shadow-sm disabled:opacity-50">
          <Download className="w-4 h-4 text-slate-400" /> {busy === "export" ? "Exporting..." : "Export CSV"}
        </button>
        <button
          onClick={moveOverpayments}
          disabled={!!busy || unpostedTotal > 0}
          title={unpostedTotal > 0 ? "Post the unposted documents first." : "Move money received beyond what is owed from Fees Receivable to Fees Received in Advance."}
          className="flex items-center justify-center gap-2 px-4 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold text-sm hover:bg-slate-50 shadow-sm disabled:opacity-50"
        >
          {busy === "reclass" ? "Moving..." : "Move overpayments to Fees in Advance"}
        </button>
      </div>

      {!selected ? (
        <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50">
            <h3 className="font-black text-slate-800 text-lg">Account Summary</h3>
            <p className="text-sm text-slate-500">Activity {filters.from || filters.to ? `from ${filters.from || "the start"} to ${filters.to || "today"}` : "for all dates"}. Pick an account to see its lines.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-primary-900 text-xs uppercase font-bold text-white">
                <tr><th className="px-6 py-3">Account</th><th className="px-6 py-3">Type</th><th className="px-6 py-3 text-right">Debits</th><th className="px-6 py-3 text-right">Credits</th><th className="px-6 py-3 text-right">Closing Balance</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.length === 0 ? (
                  <tr><td colSpan={5} className="px-6 py-10 text-center text-slate-500">No posted transactions yet.</td></tr>
                ) : summary.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => go({ account: s.id })}>
                    <td className="px-6 py-3 font-bold text-slate-800">{s.code} - {s.name}</td>
                    <td className="px-6 py-3 text-xs">{s.type}</td>
                    <td className="px-6 py-3 text-right">{money(s.debit)}</td>
                    <td className="px-6 py-3 text-right">{money(s.credit)}</td>
                    <td className="px-6 py-3 text-right font-black text-slate-800">{money(s.closing)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row justify-between gap-2">
            <div>
              <h3 className="font-black text-slate-800 text-lg">{selected.code} - {selected.name}</h3>
              <p className="text-sm text-slate-500">{selected.type} · balances on the account&apos;s normal side · {filters.total.toLocaleString()} lines</p>
            </div>
            <div className="text-right">
              <p className="text-sm text-slate-500">Opening {money(opening)}</p>
              <p className="font-black text-xl text-primary-900">Closing {money(closing)}</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-primary-900 text-xs uppercase font-bold text-white">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Entry</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Source document</th>
                  <th className="px-4 py-3">Posted by</th>
                  <th className="px-4 py-3 text-right">Debit</th>
                  <th className="px-4 py-3 text-right">Credit</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filters.page === 1 && (
                  <tr className="bg-slate-50"><td className="px-4 py-2" colSpan={7}>Opening balance</td><td className="px-4 py-2 text-right font-bold">{money(opening)}</td></tr>
                )}
                {lines.length === 0 ? (
                  <tr><td colSpan={8} className="px-6 py-10 text-center text-slate-500">No transactions in this period.</td></tr>
                ) : lines.map((l) => {
                  const base = l.sourceType?.replace(" REVERSAL", "") ?? "";
                  return (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">{new Date(l.date).toLocaleDateString("en-KE")}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-bold text-slate-700">{l.entryNumber}</td>
                      <td className="px-4 py-3">{l.description}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs">
                        <span className="font-bold text-slate-500">{SOURCE[base] ?? (base || "Legacy")}{l.sourceType?.endsWith("REVERSAL") ? " (reversal)" : ""}</span>
                        {l.sourceLabel && <div className="text-slate-800">{l.sourceLabel}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">{l.postedBy}</td>
                      <td className="px-4 py-3 text-right text-green-700 font-semibold">{l.debit ? money(l.debit) : "-"}</td>
                      <td className="px-4 py-3 text-right text-rose-700 font-semibold">{l.credit ? money(l.credit) : "-"}</td>
                      <td className="px-4 py-3 text-right font-black text-slate-800">{money(l.balance)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="p-4 border-t border-slate-100 flex items-center justify-between text-sm text-slate-500">
            <span>Page {filters.page} of {pages}</span>
            <div className="flex gap-1">
              <button disabled={filters.page <= 1} onClick={() => go({ page: filters.page - 1 })} className="px-3 py-1 border border-slate-200 bg-white rounded disabled:opacity-50">Prev</button>
              <button disabled={filters.page >= pages} onClick={() => go({ page: filters.page + 1 })} className="px-3 py-1 border border-slate-200 bg-white rounded disabled:opacity-50">Next</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
