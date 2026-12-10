"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

type Res = { success: true; id?: string } | { success: false; error: string };
type RouteInput = { routeName: string; driverId?: string | null; vehiclePlate?: string | null; costPerTerm?: number | null };

export async function getRoutes() {
  const actor = await getActor();
  return await prisma.transportRoute.findMany({
    where: { tenantId: actor.tenantId },
    include: {
      driver: { select: { firstName: true, lastName: true } },
      assignments: { select: { id: true, pickupPoint: true } },
      trips: { orderBy: { date: "desc" }, take: 1 },
    },
    orderBy: { routeName: "asc" },
  });
}

/** The school's vehicles (for the route vehicle picker) and active staff (driver picker). */
export async function getRouteOptions() {
  const actor = await getActor();
  const [vehicles, drivers] = await Promise.all([
    prisma.vehicle.findMany({
      where: { tenantId: actor.tenantId },
      select: { id: true, registrationNumber: true, capacity: true, status: true },
      orderBy: { registrationNumber: "asc" },
    }),
    prisma.staff.findMany({
      where: { tenantId: actor.tenantId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ]);
  return { vehicles, drivers };
}

async function clean(tenantId: string, data: RouteInput, exceptId?: string) {
  const routeName = data.routeName?.trim();
  if (!routeName) throw new Error("Route name is required.");
  const cost = data.costPerTerm == null || (data.costPerTerm as unknown) === "" ? null : Number(data.costPerTerm);
  if (cost != null && (!Number.isFinite(cost) || cost < 0)) throw new Error("Cost per term must be 0 or more.");
  const dup = await prisma.transportRoute.findFirst({
    where: { tenantId, routeName: { equals: routeName, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
  });
  if (dup) throw new Error(`A route named "${routeName}" already exists.`);
  let vehiclePlate: string | null = null;
  if (data.vehiclePlate) {
    const v = await prisma.vehicle.findFirst({ where: { tenantId, registrationNumber: data.vehiclePlate } });
    if (!v) throw new Error("Vehicle not found.");
    vehiclePlate = v.registrationNumber;
    if (exceptId) {
      const assigned = await prisma.transportAssignment.count({ where: { routeId: exceptId } });
      if (assigned > v.capacity) throw new Error(`${v.registrationNumber} seats ${v.capacity}, but ${assigned} students are on this route.`);
    }
  }
  let driverId: string | null = null;
  if (data.driverId) {
    const d = await prisma.staff.findFirst({ where: { id: data.driverId, tenantId } });
    if (!d) throw new Error("Driver not found.");
    driverId = d.id;
  }
  return { routeName, costPerTerm: cost, vehiclePlate, driverId };
}

export async function createRoute(data: RouteInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = await clean(actor.tenantId, data);
    const route = await prisma.transportRoute.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "TransportRoute", route.id, { routeName: fields.routeName });
    revalidatePath("/dashboard/operations/transport", "layout");
    return { success: true, id: route.id };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to save route." };
  }
}

export async function updateRoute(routeId: string, data: RouteInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = await clean(actor.tenantId, data, routeId);
    const res = await prisma.transportRoute.updateMany({ where: { id: routeId, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) throw new Error("Route not found.");
    await audit(actor, "UPDATE", "TransportRoute", routeId, fields);
    revalidatePath("/dashboard/operations/transport", "layout");
    return { success: true, id: routeId };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to save route." };
  }
}

export async function deleteRoute(routeId: string): Promise<Res> {
  try {
    const actor = await getActor();
    const route = await prisma.transportRoute.findFirst({ where: { id: routeId, tenantId: actor.tenantId }, include: { _count: { select: { assignments: true, trips: true } } } });
    if (!route) throw new Error("Route not found.");
    if (route._count.assignments > 0) throw new Error(`Cannot delete: ${route._count.assignments} student(s) are assigned to this route. Remove them first.`);
    if (route._count.trips > 0) throw new Error(`Cannot delete: this route has ${route._count.trips} trip record(s).`);
    await prisma.transportRoute.deleteMany({ where: { id: routeId, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "TransportRoute", routeId, { routeName: route.routeName });
    revalidatePath("/dashboard/operations/transport", "layout");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to delete route." };
  }
}
