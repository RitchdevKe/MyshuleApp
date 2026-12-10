import Link from "next/link";
import { Truck, Package, BookOpen, Users, Wrench, AlertTriangle, CheckCircle2, Clock, Plus, ArrowRight, HeartPulse, CalendarClock } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const TZ = "Africa/Nairobi";
const fmtKES = (n: number) => `KES ${Math.round(n).toLocaleString("en-KE")}`;

/** 00:00 today in Nairobi (UTC+3, no DST) as a UTC instant. */
function nairobiDayStart() {
  const local = new Date(Date.now() + 3 * 3600000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 3 * 3600000);
}

async function loadDashboard(tenantId: string) {
  const now = new Date();
  const dayStart = nairobiDayStart();
  const dayEnd = new Date(dayStart.getTime() + 86400000);
  const [
    vehicles, items, balances, workOrders, onLoan, overdueLoans, rooms, activeBeds,
    pendingPRs, pendingInspections, failedInspections, visitsToday, pendingVisits, todaysBookings,
  ] = await Promise.all([
    prisma.vehicle.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true } }),
    prisma.inventoryItem.findMany({ where: { tenantId, status: "ACTIVE" }, select: { id: true, minStockLevel: true, unitCost: true } }),
    prisma.inventoryBalance.groupBy({ by: ["itemId"], where: { tenantId }, _sum: { quantity: true } }),
    prisma.workOrder.findMany({ where: { tenantId, status: { in: ["PENDING", "IN_PROGRESS"] } }, select: { priority: true, dueDate: true } }),
    prisma.libraryCirculation.count({ where: { tenantId, status: { in: ["ISSUED", "OVERDUE"] } } }),
    prisma.libraryCirculation.count({ where: { tenantId, status: { in: ["ISSUED", "OVERDUE"] }, dueDate: { lt: now } } }),
    prisma.hostelRoom.aggregate({ where: { tenantId, status: { not: "MAINTENANCE" } }, _sum: { capacity: true } }),
    prisma.hostelAllocation.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.purchaseRequest.count({ where: { tenantId, status: "PENDING" } }),
    prisma.inspection.count({ where: { tenantId, status: "PENDING" } }),
    prisma.inspection.count({ where: { tenantId, status: { in: ["FAILED", "NEEDS_ATTENTION"] } } }),
    prisma.clinicVisit.count({ where: { tenantId, visitDate: { gte: dayStart, lt: dayEnd } } }),
    prisma.clinicVisit.count({ where: { tenantId, status: "PENDING" } }),
    prisma.resourceBooking.findMany({
      where: { tenantId, status: { in: ["PENDING", "CONFIRMED"] }, startTime: { lt: dayEnd }, endTime: { gt: dayStart } },
      include: { facility: { select: { name: true } } },
      orderBy: { startTime: "asc" },
      take: 8,
    }),
  ]);

  const qty = new Map(balances.map((b) => [b.itemId, b._sum.quantity ?? 0]));
  const inventoryValue = items.reduce((n, i) => n + (qty.get(i.id) ?? 0) * i.unitCost, 0);
  const lowStock = items.filter((i) => (qty.get(i.id) ?? 0) <= i.minStockLevel).length;
  const vCount = (s: string) => vehicles.find((v) => v.status === s)?._count._all ?? 0;
  const vehiclesTotal = vehicles.reduce((n, v) => n + v._count._all, 0);
  const urgentWO = workOrders.filter((w) => w.priority === "HIGH" || w.priority === "URGENT").length;
  const overdueWO = workOrders.filter((w) => w.dueDate && w.dueDate < now).length;
  const bedCapacity = rooms._sum.capacity ?? 0;

  return {
    vehiclesTotal, vehiclesActive: vCount("ACTIVE"), vehiclesMaintenance: vCount("MAINTENANCE"),
    inventoryValue, itemCount: items.length, lowStock,
    openWO: workOrders.length, urgentWO, overdueWO,
    onLoan, overdueLoans,
    bedCapacity, activeBeds,
    pendingPRs, pendingInspections, failedInspections, visitsToday, pendingVisits,
    todaysBookings,
  };
}

export default async function OperationsDashboard() {
  const tenantId = await requireTenantId();
  const d = await loadDashboard(tenantId);
  const occupancy = d.bedCapacity ? Math.round((d.activeBeds / d.bedCapacity) * 100) : null;

  const kpis = [
    { label: "Fleet", value: String(d.vehiclesTotal), sub: `${d.vehiclesActive} active - ${d.vehiclesMaintenance} in maintenance`, icon: Truck, tone: "bg-blue-50 text-blue-600", href: "/dashboard/operations/transport/vehicles" },
    { label: "Inventory Value", value: fmtKES(d.inventoryValue), sub: `${d.itemCount} items - ${d.lowStock} at/below reorder level`, icon: Package, tone: "bg-emerald-50 text-emerald-600", href: "/dashboard/operations/inventory/overview" },
    { label: "Open Work Orders", value: String(d.openWO), sub: `${d.urgentWO} high/urgent - ${d.overdueWO} overdue`, icon: Wrench, tone: "bg-rose-50 text-rose-600", href: "/dashboard/operations/assets/workorders" },
    { label: "Books on Loan", value: String(d.onLoan), sub: `${d.overdueLoans} overdue`, icon: BookOpen, tone: "bg-indigo-50 text-indigo-600", href: "/dashboard/operations/library/circulation" },
    { label: "Boarding Occupancy", value: occupancy === null ? "-" : `${occupancy}%`, sub: d.bedCapacity ? `${d.activeBeds} of ${d.bedCapacity} beds allocated` : "No hostel rooms set up", icon: Users, tone: "bg-purple-50 text-purple-600", href: "/dashboard/operations/hostel" },
    { label: "Clinic Today", value: String(d.visitsToday), sub: `${d.pendingVisits} visit(s) pending`, icon: HeartPulse, tone: "bg-amber-50 text-amber-600", href: "/dashboard/operations/health/visits" },
  ];

  const alerts = [
    d.lowStock > 0 && { tone: "warning", area: "Inventory", message: `${d.lowStock} item(s) at or below reorder level.`, href: "/dashboard/operations/inventory/items" },
    d.overdueLoans > 0 && { tone: "danger", area: "Library", message: `${d.overdueLoans} library book(s) overdue.`, href: "/dashboard/operations/library/circulation" },
    d.overdueWO > 0 && { tone: "danger", area: "Facilities", message: `${d.overdueWO} work order(s) past their due date.`, href: "/dashboard/operations/assets/workorders" },
    d.urgentWO > 0 && { tone: "warning", area: "Facilities", message: `${d.urgentWO} high/urgent work order(s) open.`, href: "/dashboard/operations/assets/workorders" },
    d.failedInspections > 0 && { tone: "danger", area: "Inspections", message: `${d.failedInspections} inspection(s) failed or need attention.`, href: "/dashboard/operations/assets/inspections" },
    d.vehiclesMaintenance > 0 && { tone: "warning", area: "Fleet", message: `${d.vehiclesMaintenance} vehicle(s) in maintenance.`, href: "/dashboard/operations/transport/vehicles" },
    occupancy !== null && occupancy >= 95 && { tone: "warning", area: "Boarding", message: `Boarding is ${occupancy}% full.`, href: "/dashboard/operations/hostel" },
  ].filter(Boolean) as { tone: string; area: string; message: string; href: string }[];

  const tasks = [
    { label: "Approve purchase requisitions", count: d.pendingPRs, urgent: d.pendingPRs > 0, href: "/dashboard/operations/procurement/approvals" },
    { label: "Open work orders", count: d.openWO, urgent: d.urgentWO > 0, href: "/dashboard/operations/assets/workorders" },
    { label: "Pending inspections", count: d.pendingInspections, urgent: false, href: "/dashboard/operations/assets/inspections" },
    { label: "Pending clinic visits", count: d.pendingVisits, urgent: d.pendingVisits > 0, href: "/dashboard/operations/health/visits" },
  ];

  const quickActions = [
    { label: "New Work Order", icon: Plus, href: "/dashboard/operations/assets/workorders" },
    { label: "Receive Goods", icon: Package, href: "/dashboard/operations/procurement/grn" },
    { label: "Book a Facility", icon: CalendarClock, href: "/dashboard/operations/resources/bookings" },
    { label: "Log Clinic Visit", icon: HeartPulse, href: "/dashboard/operations/health/visits" },
  ];

  const time = (dt: Date) => dt.toLocaleTimeString("en-KE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-16">
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-6">
        <div>
          <h1 className="text-4xl font-black text-slate-900 tracking-tight">Operations Command</h1>
          <p className="text-base text-slate-500 font-medium mt-2 max-w-2xl">Live view of your school&apos;s physical resources, campus services, logistics and maintenance.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {quickActions.map((a) => {
            const Icon = a.icon;
            return (
              <Link key={a.label} href={a.href} className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold transition-all shadow-sm hover:shadow-md bg-primary-900 text-white hover:bg-secondary-500">
                <Icon className="w-4 h-4" /> {a.label}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-5">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Link key={k.label} href={k.href} className="bg-white/80 backdrop-blur-xl p-6 rounded-3xl border border-white/60 shadow-lg hover:shadow-xl hover:-translate-y-1 transition-all duration-300 group">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${k.tone}`}><Icon className="w-6 h-6" /></div>
              <h3 className="text-slate-500 text-xs font-bold uppercase tracking-wider">{k.label}</h3>
              <div className="mt-1 text-2xl font-black text-slate-800 tracking-tight">{k.value}</div>
              <div className="mt-3 text-xs font-semibold text-slate-500 bg-slate-50/50 p-2 rounded-xl border border-slate-100/50">{k.sub}</div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        <div className="xl:col-span-2 space-y-8">
          <div className="bg-white/80 backdrop-blur-xl border border-white/60 rounded-[2.5rem] shadow-lg overflow-hidden">
            <div className="p-8 border-b border-slate-200/40 flex items-center gap-4">
              <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center"><AlertTriangle className="w-6 h-6" /></div>
              <div>
                <h2 className="text-2xl font-black text-slate-800 tracking-tight">Alerts</h2>
                <p className="text-sm text-slate-500 font-medium mt-1">Computed from current records</p>
              </div>
            </div>
            <div className="divide-y divide-slate-100/50">
              {alerts.length === 0 && (
                <div className="p-8 flex items-center gap-3 text-emerald-700 font-bold"><CheckCircle2 className="w-5 h-5" /> Nothing needs attention right now.</div>
              )}
              {alerts.map((a) => (
                <div key={a.message} className="p-6 flex flex-col sm:flex-row sm:items-center gap-5">
                  <div className={`shrink-0 p-3 rounded-2xl ${a.tone === "danger" ? "bg-rose-50 text-rose-600 border border-rose-100" : "bg-amber-50 text-amber-600 border border-amber-100"}`}><AlertTriangle className="w-5 h-5" /></div>
                  <div className="flex-1">
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-500">{a.area}</span>
                    <p className="text-base font-bold text-slate-700 leading-snug mt-1">{a.message}</p>
                  </div>
                  <Link href={a.href} className="shrink-0 text-sm font-bold bg-primary-900 text-white hover:bg-secondary-500 px-5 py-2.5 rounded-xl transition-colors">Open</Link>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-xl border border-white/60 rounded-[2.5rem] shadow-lg p-8">
            <div className="mb-8 flex items-center gap-4">
              <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center"><CheckCircle2 className="w-6 h-6" /></div>
              <div>
                <h2 className="text-2xl font-black text-slate-800 tracking-tight">Pending Tasks</h2>
                <p className="text-sm text-slate-500 font-medium mt-1">Actions awaiting approval or execution</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tasks.map((t) => (
                <Link key={t.label} href={t.href} className="flex items-center justify-between p-5 bg-white border border-slate-100 rounded-2xl hover:border-indigo-200 hover:shadow-md transition-all group/task">
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-10 rounded-full ${t.urgent ? "bg-rose-500" : "bg-slate-200"}`} />
                    <span className="text-sm font-bold text-slate-700 group-hover/task:text-indigo-700">{t.label}</span>
                  </div>
                  <span className={`px-4 py-1.5 rounded-xl text-sm font-black ${t.urgent ? "bg-rose-50 text-rose-700" : "bg-slate-50 text-slate-600"}`}>{t.count}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-8">
          <div className="bg-white/80 backdrop-blur-xl border border-white/60 rounded-[2.5rem] shadow-lg p-8">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center"><Clock className="w-6 h-6" /></div>
              <div>
                <h2 className="text-2xl font-black text-slate-800 tracking-tight">Today&apos;s Bookings</h2>
                <p className="text-sm text-slate-500 font-medium mt-1">Facilities and equipment in use today</p>
              </div>
            </div>
            {d.todaysBookings.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">No facility or equipment bookings today.</p>
            ) : (
              <div className="relative border-l-2 border-slate-200/60 ml-4 space-y-5 pb-2">
                {d.todaysBookings.map((b) => (
                  <div key={b.id} className="relative pl-8">
                    <div className={`absolute -left-[11px] top-1 w-5 h-5 rounded-full border-4 border-white ${b.endTime < new Date() ? "bg-emerald-500" : "bg-slate-300"}`} />
                    <div className="bg-white/60 p-4 rounded-2xl border border-slate-100">
                      <span className="text-xs font-black tracking-wider px-2 py-1 rounded-lg bg-slate-100 text-slate-600">{time(b.startTime)} - {time(b.endTime)}</span>
                      <p className="text-base font-bold mt-2 text-slate-800">{b.title}</p>
                      <p className="text-sm font-medium text-slate-500">{b.facility?.name ?? "Equipment"}{b.bookedFor ? ` - ${b.bookedFor}` : ""}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <Link href="/dashboard/operations/resources/calendar" className="w-full mt-6 py-4 rounded-2xl bg-primary-900 text-white hover:bg-secondary-500 text-sm font-bold transition-colors flex items-center justify-center gap-2">
              Open calendar <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
