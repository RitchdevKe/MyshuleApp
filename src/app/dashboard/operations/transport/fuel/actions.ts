"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, audit } from "@/lib/ownership";

type Res = { success: true } | { success: false; error: string };

export async function getFuelRecords() {
  const actor = await getActor();
  return await prisma.fuelRecord.findMany({
    where: { tenantId: actor.tenantId },
    include: { vehicle: { select: { id: true, registrationNumber: true, driver: { select: { firstName: true, lastName: true } } } } },
    orderBy: { date: "desc" },
  });
}

export async function createFuelRecord(data: { vehicleId: string; amount: number; cost: number; odometer?: number | null; notes?: string | null; date?: string | null }): Promise<Res> {
  try {
    const actor = await getActor();
    const t = actor.tenantId;
    if (!data.vehicleId) throw new Error("Choose a vehicle.");
    const amount = Number(data.amount);
    const cost = Number(data.cost);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Volume must be more than 0 litres.");
    if (!Number.isFinite(cost) || cost < 0) throw new Error("Cost must be 0 or more.");
    const odometer = data.odometer == null ? null : Number(data.odometer);
    if (odometer != null && (!Number.isInteger(odometer) || odometer < 0)) throw new Error("Odometer must be a whole number of km.");
    const date = data.date ? new Date(data.date) : new Date();
    if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
    if (date.getTime() > Date.now() + 24 * 3600 * 1000) throw new Error("Date can't be in the future.");
    const vehicle = await prisma.vehicle.findFirst({ where: { id: data.vehicleId, tenantId: t }, select: { id: true, registrationNumber: true } });
    if (!vehicle) throw new Error("Vehicle not found.");
    if (odometer != null) {
      const last = await prisma.fuelRecord.findFirst({
        where: { tenantId: t, vehicleId: vehicle.id, odometer: { not: null }, date: { lte: date } },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        select: { odometer: true },
      });
      if (last?.odometer != null && odometer < last.odometer) throw new Error(`Odometer can't be below the last reading for ${vehicle.registrationNumber} (${last.odometer.toLocaleString()} km).`);
    }
    const rec = await prisma.fuelRecord.create({
      data: { tenantId: t, ...stampCreate(actor), vehicleId: vehicle.id, amount, cost, odometer, notes: data.notes?.trim() || null, date },
    });
    await audit(actor, "CREATE", "FuelRecord", rec.id, { vehicleId: vehicle.id, amount, cost });
    revalidatePath("/dashboard/operations/transport/fuel");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to save fuel entry." };
  }
}

export async function deleteFuelRecord(id: string): Promise<Res> {
  try {
    const actor = await getActor();
    const rec = await prisma.fuelRecord.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!rec) throw new Error("Fuel record not found.");
    await prisma.fuelRecord.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "FuelRecord", id, { vehicleId: rec.vehicleId, amount: rec.amount, cost: rec.cost });
    revalidatePath("/dashboard/operations/transport/fuel");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to delete fuel entry." };
  }
}

export async function getVehicles() {
  const actor = await getActor();
  return prisma.vehicle.findMany({
    where: { tenantId: actor.tenantId },
    select: { id: true, registrationNumber: true, make: true, model: true, status: true },
    orderBy: { registrationNumber: "asc" },
  });
}
