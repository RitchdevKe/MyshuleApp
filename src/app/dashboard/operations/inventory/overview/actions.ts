import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { fmtKES } from "../_lib/format";

// Server-only loader (not a server action), always scoped to the signed-in school.

export async function getInventoryOverviewData() {
  const tenant = { id: await requireTenantId() };

  // 1. Total Stock Value & Value by Category
  const items = await prisma.inventoryItem.findMany({
    where: { tenantId: tenant.id, status: "ACTIVE" },
    include: {
      inventoryBalances: true,
      movements: { orderBy: { date: "desc" }, take: 1, select: { date: true } },
    }
  });

  let totalValue = 0;
  const categoryValues: Record<string, number> = {};

  items.forEach(item => {
    const totalQty = item.inventoryBalances.reduce((sum, bal) => sum + bal.quantity, 0);
    const value = totalQty * item.unitCost;
    totalValue += value;

    if (!categoryValues[item.category]) {
      categoryValues[item.category] = 0;
    }
    categoryValues[item.category] += value;
  });

  const categories = Object.entries(categoryValues)
    .sort((a, b) => b[1] - a[1]) // Sort by value desc
    .map(([name, value]) => ({
      name,
      value,
      percent: totalValue > 0 ? Math.round((value / totalValue) * 100) : 0,
    }));

  const colors = ["bg-indigo-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-cyan-500", "bg-purple-500"];
  const stockCategories = categories.map((cat, index) => ({
    ...cat,
    formattedValue: fmtKES(cat.value),
    color: colors[index % colors.length],
  }));

  // 2. Active SKUs
  const activeSkusCount = items.filter(item => item.status === "ACTIVE").length;

  // 3. Active Stores
  const storesCount = await prisma.store.count({
    where: { tenantId: tenant.id, status: "ACTIVE" }
  });

  // 4. Low Stock Alerts
  const alerts = items
    .map(item => {
      const totalQty = item.inventoryBalances.reduce((sum, bal) => sum + bal.quantity, 0);
      return {
        id: item.id,
        item: item.name,
        qty: totalQty,
        threshold: item.minStockLevel,
        lastMove: item.movements[0]?.date ?? null,
      };
    })
    .filter(item => item.qty <= item.threshold && item.threshold > 0)
    .map(item => ({
      ...item,
      status: item.qty === 0 ? "Out of Stock" : "Low Stock",
      time: item.lastMove ? `Last movement ${item.lastMove.toLocaleDateString("en-KE")}` : "No movements yet",
    }))
    .sort((a, b) => a.qty - b.qty); // Sort by quantity (0 first)

  const lowStockAlertsCount = alerts.length;

  // 5. Items Issued YTD
  const currentYear = new Date().getFullYear();
  const startOfYear = new Date(currentYear, 0, 1);
  
  const issuesYtd = await prisma.stockIssue.aggregate({
    where: {
      tenantId: tenant.id,
      date: { gte: startOfYear },
      status: "COMPLETED",
    },
    _sum: {
      quantity: true
    }
  });
  
  const itemsIssuedYtd = issuesYtd._sum.quantity || 0;

  return {
    totalValue,
    formattedTotalValue: fmtKES(totalValue),
    activeSkusCount,
    storesCount,
    lowStockAlertsCount,
    itemsIssuedYtd,
    stockCategories,
    recentAlerts: alerts.slice(0, 10),
  };
}
