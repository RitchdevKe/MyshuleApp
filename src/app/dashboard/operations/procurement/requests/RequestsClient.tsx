"use client";

import React, { useState } from "react";
import { FileText, Search, Clock, CheckCircle2, XCircle, Plus, X } from "lucide-react";
import { createPurchaseRequest, cancelPurchaseRequest } from "./actions";
import { fmtKES } from "../../inventory/_lib/format";

type PurchaseRequest = { id: string; requestNumber: string; department: string | null; description: string; amount: number; status: string; requestedBy: string; createdAt: string };

export default function RequestsClient({ requests: initial }: { requests: PurchaseRequest[] }) {
  const [requests, setRequests] = useState<PurchaseRequest[]>(initial);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const summary = {
    total: requests.length,
    pending: requests.filter((r) => r.status === "PENDING").length,
    approvedValue: requests.filter((r) => r.status === "APPROVED").reduce((a, r) => a + r.amount, 0),
  };
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Statuses");

  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    const formData = new FormData(e.currentTarget);
    try {
      const res = await createPurchaseRequest({
        department: formData.get("department") as string,
        description: formData.get("description") as string,
        amount: parseFloat(formData.get("amount") as string),
      });
      if (!res.ok) { setError(res.error); return; }
      const row = res.data as unknown as PurchaseRequest;
      setRequests((prev) => [row, ...prev]);
      setNotice(`Request ${row.requestNumber} submitted for approval.`);
      setIsModalOpen(false);
    } catch (err) {
      console.error(err);
      setError("Could not save the request. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async (id: string) => {
    if (!confirm("Cancel this purchase request?")) return;
    const res = await cancelPurchaseRequest(id);
    if (!res.ok) { alert(res.error); return; }
    setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status: "CANCELLED" } : r)));
    setNotice("Request cancelled.");
  };

  const filteredRequests = requests.filter(r => {
    const matchesSearch = r.requestNumber.toLowerCase().includes(search.toLowerCase()) || 
                          r.description.toLowerCase().includes(search.toLowerCase()) || 
                          (r.department && r.department.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "All Statuses" || r.status === statusFilter.toUpperCase();
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {notice && <div className="px-4 py-3 rounded-2xl bg-emerald-50 text-emerald-700 text-sm font-bold flex justify-between">{notice}<button onClick={() => setNotice("")}>x</button></div>}
      <div className="bg-white/80 backdrop-blur-xl rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
           <div className="flex items-center gap-4">
              <div className="p-3 bg-primary-50 text-primary-600 rounded-2xl hidden md:block">
                 <FileText className="w-6 h-6" />
              </div>
              <div>
                 <h2 className="text-lg font-black text-slate-800">Purchase Requests</h2>
                 <p className="text-sm font-medium text-slate-500">Track and manage internal requisition requests from all departments.</p>
              </div>
           </div>
           <div className="flex gap-4 items-center">
              <div className="text-center px-4 border-r border-slate-200">
                 <p className="text-2xl font-black text-slate-800">{summary.total}</p>
                 <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total requests</p>
              </div>
              <div className="text-center px-4 border-r border-slate-200">
                 <p className="text-2xl font-black text-amber-600">{summary.pending}</p>
                 <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">Pending Approval</p>
              </div>
              <div className="text-center px-4">
                 <p className="text-2xl font-black text-emerald-600">{fmtKES(summary.approvedValue)}</p>
                 <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Approved Value</p>
              </div>
              <button onClick={() => { setError(""); setIsModalOpen(true); }} className="ml-2 flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-bold text-sm transition-all shadow-sm">
                 <Plus className="w-4 h-4" />
                 New Request
              </button>
           </div>
        </div>

        <div className="p-5 border-b border-slate-200/60 flex flex-col md:flex-row justify-between items-center gap-4">
           <div className="flex items-center gap-2 w-full md:w-auto relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by ID, description, or department..." className="w-full md:w-80 pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/60 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-900" />
           </div>
           <div className="flex gap-2">
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-4 py-2 bg-white border border-slate-200/60 rounded-xl text-sm font-bold text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-900 cursor-pointer">
                 <option>All Statuses</option>
                 <option>Pending</option>
                 <option>Approved</option>
                 <option>Rejected</option>
                 <option>Cancelled</option>
              </select>
           </div>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Request ID</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Department</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Description</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Estimated Cost</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="py-4 px-6 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRequests.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-4 px-6">
                    <span className="font-bold text-slate-700 text-sm">{req.requestNumber}</span>
                    <p className="text-[10px] font-bold text-slate-400 mt-0.5">{new Date(req.createdAt).toLocaleDateString()}</p>
                  </td>
                  <td className="py-4 px-6">
                    <span className="font-bold text-slate-800 text-sm">{req.department || "N/A"}</span>
                  </td>
                  <td className="py-4 px-6">
                    <p className="font-bold text-slate-800 text-sm">{req.description}</p>
                    <p className="text-[10px] font-medium text-slate-400 mt-0.5">By {req.requestedBy}</p>
                  </td>
                  <td className="py-4 px-6 text-right">
                    <span className="font-black text-slate-800 text-sm">{fmtKES(req.amount)}</span>
                  </td>
                  <td className="py-4 px-6">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg ${
                      req.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-600' : 
                      req.status === 'REJECTED' ? 'bg-rose-50 text-rose-600' : 
                      req.status === 'CANCELLED' ? 'bg-slate-100 text-slate-500' : 
                      'bg-amber-50 text-amber-600'
                    }`}>
                      {req.status === 'APPROVED' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {req.status === 'PENDING' && <Clock className="w-3.5 h-3.5" />}
                      {req.status === 'REJECTED' && <XCircle className="w-3.5 h-3.5" />}
                      {req.status.charAt(0) + req.status.slice(1).toLowerCase()}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-right">
                     {req.status === "PENDING" ? (
                       <button onClick={() => handleCancel(req.id)} className="px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-lg transition-colors">
                          Cancel
                       </button>
                     ) : <span className="text-xs text-slate-300">-</span>}
                  </td>
                </tr>
              ))}
              {filteredRequests.length === 0 && (
                 <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 font-medium">{requests.length ? "No requests match your filters." : "No purchase requests yet. Click New Request to raise one."}</td>
                 </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h2 className="text-xl font-bold text-slate-800">New Purchase Request</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && <p className="text-sm font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">{error}</p>}
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Department</label>
                <input required type="text" name="department" className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-900 focus:outline-none" placeholder="e.g. IT & Technology" />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Description (Items Requested)</label>
                <input required type="text" name="description" className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-900 focus:outline-none" placeholder="e.g. MacBook Pro M3 (x5)" />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Estimated Cost (KES)</label>
                <input required type="number" min="0.01" step="0.01" name="amount" className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-900 focus:outline-none" placeholder="e.g. 12500.00" />
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-slate-600 font-bold hover:bg-slate-50 rounded-xl">Cancel</button>
                <button type="submit" disabled={loading} className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-xl disabled:opacity-50">
                  {loading ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
