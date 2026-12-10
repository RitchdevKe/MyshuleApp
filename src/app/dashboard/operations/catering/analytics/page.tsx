import React from "react";
import { PieChart, TrendingUp, Package, Activity, ChefHat, AlertTriangle } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

const MEALS = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];

async function getAnalytics() {
  const tenantId = await requireTenantId();
  const since = new Date();
  since.setDate(since.getDate() - 30);
  since.setHours(0, 0, 0, 0);
  const soon = new Date();
  soon.setDate(soon.getDate() + 14);

  const [mealsByType, inventory, tasks, menuCount] = await Promise.all([
    prisma.mealAttendance.groupBy({
      by: ["mealType"],
      where: { tenantId, status: "PRESENT", date: { gte: since } },
      _count: { _all: true },
    }),
    prisma.foodInventory.findMany({
      where: { tenantId },
      select: { id: true, itemName: true, quantity: true, minLevel: true, unit: true, expiryDate: true },
      orderBy: { itemName: "asc" },
    }),
    prisma.kitchenTask.findMany({ where: { tenantId }, select: { status: true, dueDate: true } }),
    prisma.cateringMenu.count({ where: { tenantId, status: "ACTIVE" } }),
  ]);

  const served = MEALS.map((m) => ({ meal: m, count: mealsByType.find((x) => x.mealType === m)?._count._all ?? 0 }));
  const totalServed = served.reduce((s, x) => s + x.count, 0);
  const low = inventory.filter((i) => i.quantity <= i.minLevel);
  const expiring = inventory.filter((i) => i.expiryDate && i.expiryDate <= soon);
  const now = new Date();
  const overdue = tasks.filter((t) => t.status !== "COMPLETED" && t.dueDate < now).length;
  const completed = tasks.filter((t) => t.status === "COMPLETED").length;
  return { served, totalServed, inventory, low, expiring, tasks: tasks.length, overdue, completed, menuCount };
}

export default async function AnalyticsPage() {
  const a = await getAnalytics();

  const stats = [
    { label: "Meals Served (30 days)", value: a.totalServed.toLocaleString(), icon: TrendingUp },
    { label: "Food Inventory Items", value: a.inventory.length.toLocaleString(), note: `${a.low.length} low / out`, icon: Package },
    { label: "Kitchen Tasks", value: a.tasks.toLocaleString(), note: `${a.completed} done, ${a.overdue} overdue`, icon: ChefHat },
  ];
  const max = Math.max(1, ...a.served.map((s) => s.count));

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-black text-slate-800">Catering Analytics</h2>
        <p className="text-sm font-medium text-slate-500 mt-1">Meals served, food stock and kitchen work, from recorded data. {a.menuCount} active menu items.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="bg-white/80 backdrop-blur-xl border border-slate-200/60 rounded-3xl p-6 shadow-sm">
              <div className="flex justify-between items-start mb-4">
                <div className="w-12 h-12 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-500 shadow-inner">
                  <Icon className="w-6 h-6" />
                </div>
                {stat.note && <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-600">{stat.note}</span>}
              </div>
              <p className="text-slate-500 font-semibold text-sm">{stat.label}</p>
              <p className="text-3xl font-black text-slate-800 mt-1">{stat.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50">
            <h3 className="font-black text-slate-800 flex items-center gap-2">
              <PieChart className="w-4 h-4 text-indigo-500" /> Meals served by meal (last 30 days)
            </h3>
          </div>
          <div className="p-6 space-y-5">
            {a.totalServed === 0 ? (
              <p className="text-sm text-slate-400">No meals recorded in the last 30 days. Record them on the Meal Attendance tab.</p>
            ) : (
              a.served.map((s) => (
                <div key={s.meal}>
                  <div className="flex justify-between text-sm font-bold text-slate-700 mb-2">
                    <span className="capitalize">{s.meal.toLowerCase()}</span>
                    <span>{s.count.toLocaleString()}</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2">
                    <div className="bg-indigo-500 h-2 rounded-full" style={{ width: `${(s.count / max) * 100}%` }}></div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-xl border border-slate-200/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 bg-slate-50/50">
            <h3 className="font-black text-slate-800 flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-500" /> Stock alerts
            </h3>
          </div>
          <div className="p-6 space-y-3">
            {a.low.length === 0 && a.expiring.length === 0 ? (
              <p className="text-sm text-slate-400">{a.inventory.length === 0 ? "No food inventory recorded yet." : "No low-stock or soon-expiring items."}</p>
            ) : (
              <>
                {a.low.map((i) => (
                  <div key={"l" + i.id} className="flex justify-between items-center text-sm">
                    <span className="font-bold text-slate-700 flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-500" />{i.itemName}</span>
                    <span className="text-slate-500">{i.quantity} {i.unit} (min {i.minLevel})</span>
                  </div>
                ))}
                {a.expiring.map((i) => (
                  <div key={"e" + i.id} className="flex justify-between items-center text-sm">
                    <span className="font-bold text-slate-700 flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-rose-500" />{i.itemName}</span>
                    <span className="text-slate-500">expires {i.expiryDate!.toLocaleDateString()}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
