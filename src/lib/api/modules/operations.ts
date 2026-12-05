import prisma from "@/lib/prisma";
import {
  ApiContext,
  ApiQueryParams,
  formatClassLabel,
  parsePositiveInt,
  startOfDay,
  strParam,
  studentLevelWhere,
} from "../context";

export async function getClinicVisits(ctx: ApiContext, params: ApiQueryParams) {
  const days = parsePositiveInt(params.days, 30, 365);
  const studentQuery = strParam(params, "student");
  const status = strParam(params, "status")?.toUpperCase();
  const limit = parsePositiveInt(params.limit, 30, 100);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const visits = await prisma.clinicVisit.findMany({
    where: {
      tenantId: ctx.tenantId,
      visitDate: { gte: since },
      ...(status ? { status } : {}),
      student: {
        ...studentLevelWhere(ctx.level),
        ...(studentQuery
          ? {
              OR: [
                { firstName: { contains: studentQuery, mode: "insensitive" } },
                { lastName: { contains: studentQuery, mode: "insensitive" } },
                { admissionNumber: { contains: studentQuery, mode: "insensitive" } },
              ],
            }
          : {}),
      },
    },
    include: {
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          admissionNumber: true,
          medicalConditions: true,
          medicalRecord: { select: { bloodGroup: true, allergies: true, conditions: true } },
          enrollments: {
            include: { class: { select: { name: true } }, stream: { select: { name: true } } },
            take: 1,
          },
        },
      },
    },
    orderBy: { visitDate: "desc" },
    take: limit,
  });

  // Group repeat visitors and common reasons
  const visitorCounts = new Map<
    string,
    { studentName: string; admissionNumber: string; class: string; visitCount: number; reasons: string[] }
  >();
  const reasonCounts: Record<string, number> = {};

  for (const v of visits) {
    const key = v.studentId;
    const cur = visitorCounts.get(key) || {
      studentName: `${v.student.firstName} ${v.student.lastName}`,
      admissionNumber: v.student.admissionNumber,
      class: formatClassLabel(v.student.enrollments[0]),
      visitCount: 0,
      reasons: [],
    };
    cur.visitCount++;
    if (!cur.reasons.includes(v.reason)) cur.reasons.push(v.reason);
    visitorCounts.set(key, cur);

    const reasonKey = v.diagnosis || v.reason;
    reasonCounts[reasonKey] = (reasonCounts[reasonKey] || 0) + 1;
  }

  const repeatVisitors = Array.from(visitorCounts.values())
    .filter((v) => v.visitCount >= 2)
    .sort((a, b) => b.visitCount - a.visitCount);

  return {
    level: ctx.level,
    periodDays: days,
    totalVisits: visits.length,
    uniqueStudents: visitorCounts.size,
    repeatVisitors,
    topReasons: Object.entries(reasonCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([reason, count]) => ({ reason, count })),
    visits: visits.map((v) => ({
      visitDate: v.visitDate.toISOString().split("T")[0],
      studentName: `${v.student.firstName} ${v.student.lastName}`,
      admissionNumber: v.student.admissionNumber,
      class: formatClassLabel(v.student.enrollments[0]),
      reason: v.reason,
      diagnosis: v.diagnosis,
      treatment: v.treatment,
      status: v.status,
      handledBy: v.handledBy,
      knownAllergies: v.student.medicalRecord?.allergies || null,
      knownConditions: v.student.medicalRecord?.conditions || v.student.medicalConditions || null,
    })),
  };
}

export async function getMedicalRecords(ctx: ApiContext, params: ApiQueryParams) {
  const studentQuery = strParam(params, "student");
  const limit = parsePositiveInt(params.limit, 25, 100);

  const records = await prisma.medicalRecord.findMany({
    where: {
      tenantId: ctx.tenantId,
      student: {
        ...studentLevelWhere(ctx.level),
        ...(studentQuery
          ? {
              OR: [
                { firstName: { contains: studentQuery, mode: "insensitive" } },
                { lastName: { contains: studentQuery, mode: "insensitive" } },
                { admissionNumber: { contains: studentQuery, mode: "insensitive" } },
              ],
            }
          : {}),
      },
    },
    include: {
      student: {
        select: {
          firstName: true,
          lastName: true,
          admissionNumber: true,
          medicalConditions: true,
          enrollments: {
            include: { class: { select: { name: true } }, stream: { select: { name: true } } },
            take: 1,
          },
          emergencyContacts: { orderBy: { priority: "asc" }, take: 2 },
        },
      },
    },
    take: limit,
  });

  return {
    count: records.length,
    records: records.map((r) => ({
      studentName: `${r.student.firstName} ${r.student.lastName}`,
      admissionNumber: r.student.admissionNumber,
      class: formatClassLabel(r.student.enrollments[0]),
      bloodGroup: r.bloodGroup,
      allergies: r.allergies,
      conditions: r.conditions || r.student.medicalConditions,
      immunizations: r.immunizations,
      notes: r.notes,
      emergencyContacts: r.student.emergencyContacts.map((ec) => ({
        name: ec.name,
        relationship: ec.relationship,
        phone: ec.phoneNumber,
      })),
    })),
  };
}

export async function getWelfareSessions(ctx: ApiContext, params: ApiQueryParams) {
  const days = parsePositiveInt(params.days, 30, 365);
  const status = strParam(params, "status")?.toUpperCase();
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const sessions = await prisma.welfareSession.findMany({
    where: {
      tenantId: ctx.tenantId,
      sessionDate: { gte: since },
      ...(status ? { status } : {}),
      student: studentLevelWhere(ctx.level),
    },
    include: {
      student: { select: { firstName: true, lastName: true, admissionNumber: true } },
    },
    orderBy: { sessionDate: "desc" },
    take: 25,
  });

  return {
    count: sessions.length,
    sessions: sessions.map((s) => ({
      date: s.sessionDate.toISOString().split("T")[0],
      studentName: `${s.student.firstName} ${s.student.lastName}`,
      admissionNumber: s.student.admissionNumber,
      counselor: s.counselor,
      category: s.category,
      status: s.status,
      notes: s.notes,
    })),
  };
}

export async function getClinicInventory(ctx: ApiContext, _params: ApiQueryParams) {
  const items = await prisma.clinicInventory.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: { itemName: "asc" },
  });

  return {
    totalItems: items.length,
    lowOrOutOfStock: items.filter((i) => i.status !== "IN_STOCK" || i.quantity <= 5),
    items: items.map((i) => ({
      itemName: i.itemName,
      quantity: i.quantity,
      unit: i.unit,
      status: i.status,
      expiryDate: i.expiryDate ? i.expiryDate.toISOString().split("T")[0] : null,
    })),
  };
}

export async function getHostelOccupancy(ctx: ApiContext, _params: ApiQueryParams) {
  const [hostels, activeAllocations, recentBoarding] = await Promise.all([
    prisma.hostel.findMany({
      where: { tenantId: ctx.tenantId },
      include: {
        _count: { select: { rooms: true, allocations: { where: { status: "ACTIVE" } } } },
      },
    }),
    prisma.hostelAllocation.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE" } }),
    prisma.boardingAttendance.findMany({
      where: { tenantId: ctx.tenantId, date: { gte: startOfDay() } },
      select: { status: true },
    }),
  ]);

  const totalCapacity = hostels.reduce((s, h) => s + h.capacity, 0);

  return {
    totalCapacity,
    activeBoarders: activeAllocations,
    occupancyRatePercent: totalCapacity > 0 ? Math.round((activeAllocations / totalCapacity) * 1000) / 10 : 0,
    todayBoardingRollCall: {
      present: recentBoarding.filter((b) => b.status === "PRESENT").length,
      absent: recentBoarding.filter((b) => b.status === "ABSENT").length,
      leave: recentBoarding.filter((b) => b.status === "LEAVE").length,
    },
    hostels: hostels.map((h) => ({
      name: h.name,
      type: h.type,
      warden: h.warden,
      capacity: h.capacity,
      rooms: h._count.rooms,
      occupied: h._count.allocations,
      status: h.status,
    })),
  };
}

export async function getTransportOverview(ctx: ApiContext, _params: ApiQueryParams) {
  const [routes, vehicles, recentTrips, fuelAgg] = await Promise.all([
    prisma.transportRoute.findMany({
      where: { tenantId: ctx.tenantId },
      include: {
        driver: { select: { firstName: true, lastName: true } },
        _count: { select: { assignments: true } },
      },
    }),
    prisma.vehicle.findMany({
      where: { tenantId: ctx.tenantId },
      include: { driver: { select: { firstName: true, lastName: true } } },
    }),
    prisma.trip.findMany({
      where: { tenantId: ctx.tenantId, date: { gte: startOfDay() } },
      include: {
        route: { select: { routeName: true } },
        vehicle: { select: { registrationNumber: true } },
      },
      take: 20,
    }),
    prisma.fuelRecord.aggregate({
      where: { tenantId: ctx.tenantId, date: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
      _sum: { cost: true, amount: true },
    }),
  ]);

  return {
    routesCount: routes.length,
    totalStudentsUsingTransport: routes.reduce((s, r) => s + r._count.assignments, 0),
    routes: routes.map((r) => ({
      routeName: r.routeName,
      vehiclePlate: r.vehiclePlate,
      costPerTerm: r.costPerTerm,
      driver: r.driver ? `${r.driver.firstName} ${r.driver.lastName}` : null,
      assignedStudents: r._count.assignments,
    })),
    vehicles: vehicles.map((v) => ({
      registrationNumber: v.registrationNumber,
      makeModel: [v.make, v.model].filter(Boolean).join(" ") || "N/A",
      capacity: v.capacity,
      status: v.status,
      driver: v.driver ? `${v.driver.firstName} ${v.driver.lastName}` : null,
    })),
    todayTrips: recentTrips.map((t) => ({
      route: t.route.routeName,
      vehicle: t.vehicle.registrationNumber,
      status: t.status,
    })),
    fuelLast30Days: {
      totalCostKES: fuelAgg._sum.cost || 0,
      totalLitres: fuelAgg._sum.amount || 0,
    },
  };
}

export async function getLibraryCirculation(ctx: ApiContext, _params: ApiQueryParams) {
  const [totalBooks, issued, overdue] = await Promise.all([
    prisma.libraryBook.aggregate({
      where: { tenantId: ctx.tenantId },
      _sum: { copies: true },
      _count: true,
    }),
    prisma.libraryCirculation.count({
      where: { tenantId: ctx.tenantId, status: "ISSUED" },
    }),
    prisma.libraryCirculation.findMany({
      where: {
        tenantId: ctx.tenantId,
        status: { in: ["ISSUED", "OVERDUE"] },
        dueDate: { lt: new Date() },
      },
      include: {
        book: { select: { title: true, author: true } },
        member: { include: { student: { select: { firstName: true, lastName: true, admissionNumber: true } } } },
      },
      take: 20,
    }),
  ]);

  return {
    uniqueTitles: totalBooks._count,
    totalCopies: totalBooks._sum.copies || 0,
    currentlyIssued: issued,
    overdueCount: overdue.length,
    overdueItems: overdue.map((o) => ({
      bookTitle: o.book.title,
      studentName: `${o.member.student.firstName} ${o.member.student.lastName}`,
      admissionNumber: o.member.student.admissionNumber,
      dueDate: o.dueDate.toISOString().split("T")[0],
    })),
  };
}

export async function getCateringMenuAndMeals(ctx: ApiContext, params: ApiQueryParams) {
  const day = strParam(params, "day")?.toUpperCase();
  const [menus, foodInventory, todayMeals] = await Promise.all([
    prisma.cateringMenu.findMany({
      where: { tenantId: ctx.tenantId, status: "ACTIVE", ...(day ? { dayOfWeek: day } : {}) },
      orderBy: [{ dayOfWeek: "asc" }, { mealType: "asc" }],
    }),
    prisma.foodInventory.findMany({
      where: { tenantId: ctx.tenantId },
    }),
    prisma.mealAttendance.count({
      where: { tenantId: ctx.tenantId, date: { gte: startOfDay() }, status: "PRESENT" },
    }),
  ]);

  const lowStockFood = foodInventory.filter(
    (f) => f.status !== "IN_STOCK" || f.quantity <= f.minLevel
  );

  return {
    todayMealsServedCount: todayMeals,
    lowStockFoodCount: lowStockFood.length,
    lowStockFood: lowStockFood.map((f) => ({
      item: f.itemName,
      quantity: f.quantity,
      unit: f.unit,
      status: f.status,
    })),
    menus: menus.map((m) => ({
      dayOfWeek: m.dayOfWeek,
      mealType: m.mealType,
      name: m.name,
      description: m.description,
    })),
  };
}

export async function getInventoryStock(ctx: ApiContext, _params: ApiQueryParams) {
  const [stores, items] = await Promise.all([
    prisma.store.findMany({ where: { tenantId: ctx.tenantId } }),
    prisma.inventoryItem.findMany({
      where: { tenantId: ctx.tenantId },
      include: { inventoryBalances: { select: { quantity: true, store: { select: { name: true } } } } },
    }),
  ]);

  const enriched = items.map((item) => {
    const totalQty = item.inventoryBalances.reduce((s, b) => s + b.quantity, 0);
    return {
      code: item.code,
      name: item.name,
      category: item.category,
      unit: item.unit,
      totalQuantity: totalQty,
      minStockLevel: item.minStockLevel,
      isLowStock: totalQty <= item.minStockLevel,
    };
  });

  return {
    storesCount: stores.length,
    totalItemsCount: enriched.length,
    lowStockItems: enriched.filter((i) => i.isLowStock),
    items: enriched.slice(0, 30),
  };
}

export async function getProcurementOrders(ctx: ApiContext, _params: ApiQueryParams) {
  const [pendingRequests, recentPOs, suppliersCount] = await Promise.all([
    prisma.purchaseRequest.findMany({
      where: { tenantId: ctx.tenantId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.purchaseOrder.findMany({
      where: { tenantId: ctx.tenantId },
      include: { supplier: { select: { name: true } } },
      orderBy: { issueDate: "desc" },
      take: 15,
    }),
    prisma.supplier.count({ where: { tenantId: ctx.tenantId, status: "ACTIVE" } }),
  ]);

  return {
    activeSuppliers: suppliersCount,
    pendingRequestsCount: pendingRequests.length,
    pendingRequests: pendingRequests.map((r) => ({
      requestNumber: r.requestNumber,
      department: r.department,
      description: r.description,
      amount: r.amount,
      requestedBy: r.requestedBy,
    })),
    recentPurchaseOrders: recentPOs.map((po) => ({
      poNumber: po.poNumber,
      supplier: po.supplier.name,
      totalAmount: po.totalAmount,
      status: po.status,
      issueDate: po.issueDate.toISOString().split("T")[0],
    })),
  };
}

export async function getAssetsAndMaintenance(ctx: ApiContext, _params: ApiQueryParams) {
  const [facilities, assetsCount, openWorkOrders, maintenanceCount] = await Promise.all([
    prisma.facility.findMany({
      where: { tenantId: ctx.tenantId },
      select: { name: true, type: true, capacity: true, status: true },
      take: 25,
    }),
    prisma.asset.count({ where: { tenantId: ctx.tenantId } }),
    prisma.workOrder.findMany({
      where: { tenantId: ctx.tenantId, status: { in: ["PENDING", "IN_PROGRESS"] } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.maintenanceRecord.count({ where: { tenantId: ctx.tenantId } }),
  ]);

  return {
    facilitiesCount: facilities.length,
    totalAssets: assetsCount,
    totalMaintenanceRecords: maintenanceCount,
    openWorkOrdersCount: openWorkOrders.length,
    openWorkOrders: openWorkOrders.map((w) => ({
      orderNumber: w.orderNumber,
      title: w.title,
      priority: w.priority,
      status: w.status,
      dueDate: w.dueDate ? w.dueDate.toISOString().split("T")[0] : null,
    })),
    facilities,
  };
}
