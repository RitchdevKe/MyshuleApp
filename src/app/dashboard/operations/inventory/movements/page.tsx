import React from "react";
import { ArrowRightLeft, ArrowUpRight, ArrowDownRight, RefreshCcw } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { userNames } from "@/lib/ownership";
import MovementsClient from "./movements-client";

export default async function MovementsPage() {
  const tenantId = await requireTenantId();

  const [movements, items, stores] = await Promise.all([
    prisma.stockMovement.findMany({
      where: { tenantId },
      include: { item: true, sourceStore: true, destinationStore: true },
      orderBy: { date: "desc" },
      take: 1000,
    }),
    prisma.inventoryItem.findMany({ where: { tenantId, status: "ACTIVE" }, select: { id: true, name: true, unit: true }, orderBy: { name: "asc" } }),
    prisma.store.findMany({ where: { tenantId, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const names = await userNames(tenantId, movements.map((m) => m.createdById));
  const rows = movements.map((m) => ({ ...m, addedBy: m.createdById ? names.get(m.createdById) ?? null : null }));

  const cards = [
    { label: "Total Movements", value: movements.length, Icon: ArrowRightLeft, tone: "primary", text: "text-slate-800" },
    { label: "Stock In", value: movements.filter((m) => m.movementType === "IN").length, Icon: ArrowDownRight, tone: "emerald", text: "text-emerald-600" },
    { label: "Stock Out", value: movements.filter((m) => m.movementType === "OUT").length, Icon: ArrowUpRight, tone: "rose", text: "text-rose-600" },
    { label: "Transfers", value: movements.filter((m) => m.movementType === "TRANSFER").length, Icon: RefreshCcw, tone: "amber", text: "text-amber-600" },
  ];
  const tones: Record<string, string> = {
    primary: "bg-primary-100 text-primary-600",
    emerald: "bg-emerald-100 text-emerald-600",
    rose: "bg-rose-100 text-rose-600",
    amber: "bg-amber-100 text-amber-600",
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {cards.map(({ label, value, Icon, tone, text }) => (
          <div key={label} className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-6 shadow-sm">
            <div className={`p-2.5 rounded-xl inline-block mb-4 ${tones[tone]}`}>
              <Icon className="w-5 h-5" />
            </div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">{label}</p>
            <p className={`text-3xl font-black ${text}`}>{value}</p>
          </div>
        ))}
      </div>
      <MovementsClient movements={rows as any} items={items} stores={stores} />
    </div>
  );
}
