"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

type Res = { success: true; id?: string } | { success: false; error: string };
const STATUSES = ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

export async function getTrips() {
  const actor = await getActor();
  return await prisma.trip.findMany({
    where: { tenantId: actor.tenantId },
    include: {
      route: { select: { id: true, routeName: true } },
      vehicle: { select: { id: true, registrationNumber: true } },
      driver: { select: { firstName: true, lastName: true } },
    },
    orderBy: { date: "desc" },
  });
}

export async function getTripOptions() {
  const actor = await getActor();
  const t = actor.tenantId;
  const [routes, vehicles, drivers] = await Promise.all([
    prisma.transportRoute.findMany({ where: { tenantId: t }, select: { id: true, routeName: true, vehiclePlate: true, driverId: true }, orderBy: { routeName: "asc" } }),
    prisma.vehicle.findMany({ where: { tenantId: t, status: "ACTIVE" }, select: { id: true, registrationNumber: true, driverId: true }, orderBy: { registrationNumber: "asc" } }),
    prisma.staff.findMany({ where: { tenantId: t, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] }),
  ]);
  return { routes, vehicles, drivers };
}

export async function createTrip(data: { routeId: string; vehicleId: string; driverId?: string; date: string; status: string; notes?: string }): Promise<Res> {
  try {
    const actor = await getActor();
    const t = actor.tenantId;
    if (!data.routeId || !data.vehicleId) throw new Error("Choose a route and a vehicle.");
    const date = new Date(data.date);
    if (!data.date || Number.isNaN(date.getTime())) throw new Error("Enter a valid trip date.");
    const status = STATUSES.includes(data.status) ? data.status : "SCHEDULED";
    const [route, vehicle, driver] = await Promise.all([
      prisma.transportRoute.findFirst({ where: { id: data.routeId, tenantId: t }, select: { id: true } }),
      prisma.vehicle.findFirst({ where: { id: data.vehicleId, tenantId: t }, select: { id: true, status: true, registrationNumber: true } }),
      data.driverId ? prisma.staff.findFirst({ where: { id: data.driverId, tenantId: t }, select: { id: true } }) : Promise.resolve(null),
    ]);
    if (!route) throw new Error("Route not found.");
    if (!vehicle) throw new Error("Vehicle not found.");
    if (vehicle.status !== "ACTIVE") throw new Error(`${vehicle.registrationNumber} is not active.`);
    if (data.driverId && !driver) throw new Error("Driver not found.");
    const trip = await prisma.trip.create({
      data: {
        tenantId: t,
        ...stampCreate(actor),
        routeId: route.id,
        vehicleId: vehicle.id,
        driverId: driver?.id ?? null,
        date,
        status,
        notes: data.notes?.trim() || null,
      },
    });
    await audit(actor, "CREATE", "Trip", trip.id, { routeId: route.id, vehicleId: vehicle.id, date: data.date });
    revalidatePath("/dashboard/operations/transport/trips");
    return { success: true, id: trip.id };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to schedule trip." };
  }
}

export async function updateTripStatus(tripId: string, status: string): Promise<Res> {
  try {
    if (!STATUSES.includes(status)) throw new Error("Invalid status.");
    const actor = await getActor();
    const res = await prisma.trip.updateMany({ where: { id: tripId, tenantId: actor.tenantId }, data: { status, ...stampUpdate(actor) } });
    if (res.count === 0) throw new Error("Trip not found.");
    await audit(actor, "UPDATE", "Trip", tripId, { status });
    revalidatePath("/dashboard/operations/transport/trips");
    return { success: true, id: tripId };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to update trip." };
  }
}

export async function deleteTrip(tripId: string): Promise<Res> {
  try {
    const actor = await getActor();
    const trip = await prisma.trip.findFirst({ where: { id: tripId, tenantId: actor.tenantId } });
    if (!trip) throw new Error("Trip not found.");
    if (trip.status === "COMPLETED" || trip.status === "IN_PROGRESS") throw new Error("Only scheduled or cancelled trips can be deleted.");
    await prisma.trip.deleteMany({ where: { id: tripId, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Trip", tripId, { routeId: trip.routeId, vehicleId: trip.vehicleId });
    revalidatePath("/dashboard/operations/transport/trips");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to delete trip." };
  }
}
