"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X, Box, Car, MonitorSmartphone, Building, BookOpen } from "lucide-react";
import { registerAsset, updateAssetStatus } from "./actions";

type Asset = { id: string; assetTag: string; name: string; category: string; status: string; condition: string; cost: number; purchaseDate: string | null; journal: string | null };

const icon = (c: string) => (c === "Motor Vehicles" ? Car : c === "Computers & IT" ? MonitorSmartphone : c === "Buildings" ? Building : c === "Library" ? BookOpen : Box);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const BLANK = { assetTag: "", name: "", category: "Equipment", purchaseCost: "", purchaseDate: today(), status: "ACTIVE", funding: "BANK" };

export default function FixedAssetsClient({ assets, ledgerCost }: { assets: Asset[]; ledgerCost: number }) {
  const router = useRouter();
  const [rows, setRows] = useState(assets);
  React.useEffect(() => setRows(assets), [assets]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [err, setErr] = useState<{ field?: string; error: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const total = rows.reduce((s, a) => s + a.cost, 0);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!form.assetTag.trim()) return setErr({ field: "assetTag", error: "Asset tag is required." });
    if (!form.name.trim()) return setErr({ field: "name", error: "Asset name is required." });
    if (form.purchaseCost === "" || Number(form.purchaseCost) < 0) return setErr({ field: "purchaseCost", error: "Enter a cost of zero or more." });
    setSaving(true);
    const res = await registerAsset({ ...form, purchaseCost: Number(form.purchaseCost) });
    setSaving(false);
    if (!res.success) return setErr({ field: res.field, error: res.error });
    setOpen(false);
    setNotice({ ok: true, text: `Asset ${form.assetTag.trim()} registered${res.entryNumber ? ` and posted (${res.entryNumber})` : " (not posted to the ledger)"}.` });
    setForm(BLANK);
    router.refresh();
  };
  const changeStatus = async (a: Asset, status: string) => {
    const res = await updateAssetStatus(a.id, status);
    if (res.success) {
      setRows((rs) => rs.map((r) => (r.id === a.id ? { ...r, status } : r)));
      setNotice({ ok: true, text: `${a.assetTag} set to ${status}.` });
    } else setNotice({ ok: false, text: res.error });
  };
  const input = (f: string) => `w-full border rounded-lg px-3 py-2 text-sm ${err?.field === f ? "border-rose-400" : "border-slate-200"}`;
  const fe = (f: string) => (err?.field === f ? <p className="text-xs text-rose-600 mt-1">{err.error}</p> : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white/40 p-5 rounded-2xl border border-white/60 shadow-sm">
        <div>
          <h2 className="text-xl font-black text-slate-800">Asset Register</h2>
          <p className="text-sm text-slate-500 font-medium mt-1">School assets at cost. Purchases paid from bank, cash or on credit post to the Fixed Assets ledger account.</p>
        </div>
        <button onClick={() => { setErr(null); setForm(BLANK); setOpen(true); }} className="flex items-center gap-2 px-5 py-2.5 bg-primary-900 hover:bg-primary-800 text-white rounded-xl font-bold text-sm">
          <Plus className="w-4 h-4" /> Register Asset
        </button>
      </div>

      {notice && (
        <div className={`px-4 py-3 rounded-xl text-sm font-semibold flex justify-between ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
          <span>{notice.text}</span><button onClick={() => setNotice(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          ["Total Assets", rows.length.toLocaleString()],
          ["Total Cost (KSh)", total.toLocaleString()],
          ["Fixed Assets in ledger (KSh)", Math.round(ledgerCost).toLocaleString()],
          ["Active / In maintenance", `${rows.filter((a) => a.status === "ACTIVE").length} / ${rows.filter((a) => a.status === "MAINTENANCE").length}`],
        ].map(([l, v]) => (
          <div key={l} className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6">
            <p className="text-sm font-semibold text-slate-500">{l}</p>
            <h3 className="text-2xl font-black text-slate-800">{v}</h3>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {rows.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-500 font-medium bg-white/40 rounded-2xl border border-dashed border-slate-300">No assets registered yet. Click "Register Asset" to add one.</div>
        ) : rows.map((a) => {
          const Icon = icon(a.category);
          return (
            <div key={a.id} className="bg-white/80 rounded-3xl border border-slate-200/80 shadow-sm p-6">
              <div className="w-12 h-12 bg-primary-50 text-primary-900 rounded-2xl flex items-center justify-center mb-4"><Icon className="w-6 h-6" /></div>
              <h3 className="font-black text-slate-800 mb-1">{a.name}</h3>
              <p className="text-xs font-bold text-slate-400 uppercase">{a.category} · {a.assetTag}</p>
              <div className="space-y-2 pt-4 mt-4 border-t border-slate-100 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Cost</span><span className="font-black">KSh {a.cost.toLocaleString()}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Purchased</span><span>{a.purchaseDate ? new Date(a.purchaseDate).toLocaleDateString("en-KE") : "-"}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Ledger</span><span className="text-xs">{a.journal ?? "Not posted"}</span></div>
                <div className="flex justify-between items-center"><span className="text-slate-500">Status</span>
                  <select value={a.status} onChange={(e) => changeStatus(a, e.target.value)} className="text-xs font-bold border border-slate-200 rounded px-1 py-0.5">
                    <option value="ACTIVE">ACTIVE</option><option value="MAINTENANCE">MAINTENANCE</option><option value="RETIRED">RETIRED</option><option value="LOST">LOST</option>
                  </select>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={submit} noValidate className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center"><h3 className="font-bold text-lg">Register New Asset</h3><button type="button" onClick={() => setOpen(false)}><X className="w-5 h-5" /></button></div>
            {err && !err.field && <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-sm">{err.error}</div>}
            <div><label className="text-sm font-semibold">Asset Tag</label><input name="assetTag" value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} className={input("assetTag")} placeholder="e.g. FA-001" />{fe("assetTag")}</div>
            <div><label className="text-sm font-semibold">Asset Name</label><input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input("name")} />{fe("name")}</div>
            <div><label className="text-sm font-semibold">Category</label>
              <select name="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={input("category")}>
                {["Motor Vehicles", "Computers & IT", "Buildings", "Library", "Furniture", "Equipment", "Other"].map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-sm font-semibold">Cost (KSh)</label><input name="purchaseCost" type="number" min="0" step="0.01" value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })} className={input("purchaseCost")} />{fe("purchaseCost")}</div>
              <div><label className="text-sm font-semibold">Purchase date</label><input name="purchaseDate" type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} className={input("purchaseDate")} />{fe("purchaseDate")}</div>
            </div>
            <div><label className="text-sm font-semibold">Paid from</label>
              <select name="funding" value={form.funding} onChange={(e) => setForm({ ...form, funding: e.target.value })} className={input("funding")}>
                <option value="BANK">Bank</option><option value="CASH">Cash</option><option value="MOBILE_MONEY">Mobile money</option>
                <option value="ACCOUNTS_PAYABLE">On credit (supplier owed)</option><option value="OPENING">Already owned (opening balance)</option>
                <option value="NONE">Do not post to the ledger</option>
              </select>
            </div>
            <div><label className="text-sm font-semibold">Status</label>
              <select name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={input("status")}>
                <option value="ACTIVE">Active</option><option value="MAINTENANCE">Maintenance</option><option value="RETIRED">Retired</option><option value="LOST">Lost</option>
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-sm font-semibold text-slate-600">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-bold text-white bg-primary-900 rounded-lg disabled:opacity-50">{saving ? "Saving..." : "Save Asset"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
