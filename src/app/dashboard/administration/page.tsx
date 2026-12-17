import React from "react";
import Link from "next/link";
import { Shield, CreditCard, AlertTriangle } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export default async function AdministrationDashboard() {
  const tenantId = await requireTenantId();
  const dormantSince = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

  const [tenant, activeUsers, activeModules, totalModules, pendingRequests, dormantUsers, studentCount, staffCount] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, status: true, subscriptionPlan: true } }),
    prisma.tenantUser.count({ where: { tenantId, user: { status: "ACTIVE" } } }),
    prisma.tenantSubscription.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.systemModule.count(),
    prisma.accessRequest.count({ where: { tenantId, status: "PENDING" } }),
    prisma.tenantUser.count({
      where: { tenantId, user: { status: "ACTIVE", OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: dormantSince } }] } },
    }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.staff.count({ where: { tenantId } }),
  ]);

  const kpi = "bg-white/80 border border-slate-200/80 p-6 rounded-3xl shadow-sm hover:shadow-md transition-all group flex flex-col justify-center items-center text-center";

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/80 p-6 md:p-8 rounded-3xl border border-white/60 backdrop-blur-xl shadow-sm">
        <div>
          <h1 className="text-3xl md:text-4xl font-black text-slate-800 tracking-tight">Administration Control Center</h1>
          <p className="text-sm md:text-base text-slate-500 font-medium mt-2 max-w-2xl">
            The central control plane for identity, access, subscriptions, security, and configuration.
          </p>
        </div>
        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black uppercase tracking-wider rounded-xl px-4 py-2.5 shadow-sm flex items-center gap-2">
          <Shield className="w-4 h-4" /> {tenant?.name}: {tenant?.status ?? "Unknown"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link href="/dashboard/administration/users" className={kpi}>
          <div className="text-5xl font-black text-indigo-600 group-hover:scale-105 transition-transform">{activeUsers.toLocaleString()}</div>
          <div className="text-sm font-bold text-slate-500 uppercase tracking-widest mt-2">Active Users</div>
        </Link>
        <Link href="/dashboard/administration/security" className={kpi}>
          <div className="text-5xl font-black text-amber-600 group-hover:scale-105 transition-transform">{pendingRequests}</div>
          <div className="text-sm font-bold text-slate-500 uppercase tracking-widest mt-2">Pending Access Requests</div>
        </Link>
        <Link href="/dashboard/administration/billing/modules" className={kpi}>
          <div className="text-5xl font-black text-slate-700 group-hover:scale-105 transition-transform">{activeModules}</div>
          <div className="text-sm font-bold text-slate-500 uppercase tracking-widest mt-2">Active Modules (of {totalModules})</div>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 bg-rose-50/50 border border-rose-100 rounded-3xl p-6 shadow-sm">
          <h3 className="text-sm font-black text-rose-800 uppercase tracking-wider mb-6 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" /> Security & Access Alerts
          </h3>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-white border border-rose-100 rounded-xl shadow-sm">
              <span className="text-sm font-bold text-slate-700">Dormant Accounts (no sign-in in 90 days)</span>
              <span className="text-xs font-black bg-rose-100 text-rose-700 px-2 py-1 rounded-md">{dormantUsers}</span>
            </div>
            <div className="flex items-center justify-between p-3 bg-white border border-amber-100 rounded-xl shadow-sm">
              <span className="text-sm font-bold text-slate-700">Pending Access Requests</span>
              <span className="text-xs font-black bg-amber-100 text-amber-700 px-2 py-1 rounded-md">{pendingRequests}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-slate-800 rounded-3xl p-6 shadow-xl text-white relative overflow-hidden">
          <div className="absolute right-0 top-0 opacity-5 p-4">
            <CreditCard className="w-48 h-48" />
          </div>
          <h3 className="text-sm font-black text-indigo-300 uppercase tracking-wider mb-6 relative z-10 flex items-center gap-2">
            <CreditCard className="w-4 h-4" /> Subscription: {tenant?.subscriptionPlan ?? "Free"}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative z-10">
            <div className="space-y-3 text-sm font-bold">
              <div className="flex justify-between"><span className="text-slate-300">Active students</span><span>{studentCount.toLocaleString()}</span></div>
              <div className="flex justify-between"><span className="text-slate-300">Staff</span><span>{staffCount.toLocaleString()}</span></div>
              <div className="flex justify-between"><span className="text-slate-300">User accounts</span><span>{activeUsers.toLocaleString()}</span></div>
              <div className="text-xs text-slate-400 font-medium">No plan quotas or renewal date are configured yet.</div>
            </div>
            <div className="flex flex-col justify-center">
              <Link href="/dashboard/administration/billing" className="text-center bg-indigo-500 hover:bg-indigo-600 text-white font-bold py-2 px-4 rounded-xl transition-colors text-sm w-full md:w-auto">
                Manage Billing
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
