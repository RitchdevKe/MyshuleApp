"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

type VehicleInput = { registrationNumber: string; make: string; model: string; capacity: number; status: string; driverId?: string | null };
type Res = { success: true } | { success: false; error: string };
const STATUSES = ["ACTIVE", "MAINTENANCE", "INACTIVE"];
const TX = { maxWait: 15000, timeout: 30000 };

export async function getVehicles() {
  const actor = await getActor();
  return await prisma.vehicle.findMany({
    where: { tenantId: actor.tenantId },
    include: {
      driver: { select: { firstName: true, lastName: true } },
      _count: { select: { trips: true, fuelRecords: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

async function clean(tenantId: string, data: VehicleInput, exceptId?: string) {
  const registrationNumber = data.registrationNumber?.trim().toUpperCase().replace(/\s+/g, " ");
  if (!registrationNumber) throw new Error("Registration number is required.");
  const capacity = Number(data.capacity);
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error("Capacity must be a whole number of at least 1 seat.");
  if (!STATUSES.includes(data.status)) throw new Error("Choose a valid status.");
  // registrationNumber is unique across the whole database.
  const dup = await prisma.vehicle.findFirst({
    where: { registrationNumber: { equals: registrationNumber, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (dup) throw new Error(`Vehicle ${registrationNumber} is already registered.`);
  let driverId: string | null = null;
  if (data.driverId) {
    const d = await prisma.staff.findFirst({ where: { id: data.driverId, tenantId }, select: { id: true } });
    if (!d) throw new Error("Driver not found.");
    driverId = d.id;
  }
  return { registrationNumber, make: data.make?.trim() || null, model: data.model?.trim() || null, capacity, status: data.status, driverId };
}

export async function createVehicle(data: VehicleInput): Promise<Res> {
  try {
    const actor = await getActor();
    const fields = await clean(actor.tenantId, data);
    const v = await prisma.vehicle.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "Vehicle", v.id, { registrationNumber: fields.registrationNumber });
    revalidatePath("/dashboard/operations/transport", "layout");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Error saving vehicle." };
  }
}

export async function updateVehicle(id: string, data: VehicleInput): Promise<Res> {
  try {
    const actor = await getActor();
    const t = actor.tenantId;
    const current = await prisma.vehicle.findFirst({ where: { id, tenantId: t } });
    if (!current) throw new Error("Vehicle not found.");
    const fields = await clean(t, data, id);
    // Routes link to a vehicle by plate: capacity can't drop below a route's assigned students.
    const routes = await prisma.transportRoute.findMany({
      where: { tenantId: t, vehiclePlate: current.registrationNumber },
      select: { id: true, routeName: true, _count: { select: { assignments: true } } },
    });
    const over = routes.find((r) => r._count.assignments > fields.capacity);
    if (over) throw new Error(`Route ${over.routeName} has ${over._count.assignments} students on this vehicle; capacity can't be lower.`);
    await prisma.$transaction(async (tx) => {
      await tx.vehicle.updateMany({ where: { id, tenantId: t }, data: { ...fields, ...stampUpdate(actor) } });
      if (fields.registrationNumber !== current.registrationNumber && routes.length) {
        await tx.transportRoute.updateMany({
          where: { tenantId: t, vehiclePlate: current.registrationNumber },
          data: { vehiclePlate: fields.registrationNumber, ...stampUpdate(actor) },
        });
      }
    }, TX);
    await audit(actor, "UPDATE", "Vehicle", id, fields);
    revalidatePath("/dashboard/operations/transport", "layout");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Error saving vehicle." };
  }
}

export async function deleteVehicle(id: string): Promise<Res> {
  try {
    const actor = await getActor();
    const t = actor.tenantId;
    const v = await prisma.vehicle.findFirst({ where: { id, tenantId: t }, include: { _count: { select: { trips: true, fuelRecords: true } } } });
    if (!v) throw new Error("Vehicle not found.");
    if (v._count.trips || v._count.fuelRecords) {
      throw new Error(`Cannot delete: ${v.registrationNumber} has ${v._count.trips} trip(s) and ${v._count.fuelRecords} fuel record(s). Set it to INACTIVE instead.`);
    }
    const onRoute = await prisma.transportRoute.findFirst({ where: { tenantId: t, vehiclePlate: v.registrationNumber }, select: { routeName: true } });
    if (onRoute) throw new Error(`Cannot delete: ${v.registrationNumber} is assigned to route ${onRoute.routeName}.`);
    await prisma.vehicle.deleteMany({ where: { id, tenantId: t } });
    await audit(actor, "DELETE", "Vehicle", id, { registrationNumber: v.registrationNumber });
    revalidatePath("/dashboard/operations/transport", "layout");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Error deleting vehicle." };
  }
}

export async function getVehicleStats() {
  const actor = await getActor();
  const vehicles = await prisma.vehicle.findMany({ where: { tenantId: actor.tenantId }, select: { status: true } });
  return {
    total: vehicles.length,
    active: vehicles.filter((v) => v.status === "ACTIVE").length,
    maintenance: vehicles.filter((v) => v.status === "MAINTENANCE").length,
  };
}

export async function getDrivers() {
  const actor = await getActor();
  return await prisma.staff.findMany({
    where: { tenantId: actor.tenantId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}
