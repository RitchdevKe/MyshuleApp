"use server";

import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";

/**
 * Resources = bookings of facilities (Facility) and equipment (Asset) stored in ResourceBooking.
 * A booking blocks its resource from startTime to endTime while PENDING or CONFIRMED.
 */
export type BookingResult = { success: true; id: string } | { success: false; error: string };
type Kind = "FACILITY" | "EQUIPMENT";

const TX = { maxWait: 15000, timeout: 30000 };
const STATUSES = ["PENDING", "CONFIRMED", "CANCELLED", "COMPLETED"];
const BLOCKING = ["PENDING", "CONFIRMED"];
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
class UserError extends Error {}

function fmt(d: Date) {
  return d.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Facilities, equipment and bookings in a window (default: 60 days back, 120 ahead). */
export async function getResourceData(opts?: { from?: string; to?: string }) {
  const tenantId = await requireTenantId();
  const from = opts?.from ? new Date(opts.from) : new Date(Date.now() - 60 * 86400000);
  const to = opts?.to ? new Date(opts.to) : new Date(Date.now() + 120 * 86400000);
  const [facilities, assets, bookings] = await Promise.all([
    prisma.facility.findMany({ where: { tenantId }, select: { id: true, name: true, type: true, capacity: true, location: true, status: true }, orderBy: { name: "asc" } }),
    prisma.asset.findMany({
      where: { tenantId, status: { notIn: ["RETIRED", "LOST"] } },
      select: { id: true, name: true, assetTag: true, category: true, status: true, condition: true, facility: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.resourceBooking.findMany({
      where: { tenantId, startTime: { lt: to }, endTime: { gt: from } },
      orderBy: { startTime: "asc" },
      take: 2000,
    }),
  ]);
  const assetName = new Map(assets.map((a) => [a.id, `${a.name} (${a.assetTag})`]));
  const missingAssetIds = bookings.map((b) => b.assetId).filter((id): id is string => !!id && !assetName.has(id));
  if (missingAssetIds.length) {
    // Retired/lost equipment still shows its name on old bookings.
    const extra = await prisma.asset.findMany({ where: { tenantId, id: { in: missingAssetIds } }, select: { id: true, name: true, assetTag: true } });
    extra.forEach((a) => assetName.set(a.id, `${a.name} (${a.assetTag})`));
  }
  const facilityName = new Map(facilities.map((f) => [f.id, f.name]));
  const names = await userNames(tenantId, bookings.map((b) => b.createdById));
  return {
    facilities,
    assets: assets.map((a) => ({ id: a.id, name: a.name, assetTag: a.assetTag, category: a.category, status: a.status, condition: a.condition, location: a.facility?.name ?? null })),
    bookings: bookings.map((b) => ({
      id: b.id,
      kind: (b.facilityId ? "FACILITY" : "EQUIPMENT") as Kind,
      resourceId: b.facilityId ?? b.assetId ?? "",
      resourceName: b.facilityId ? facilityName.get(b.facilityId) ?? "Removed facility" : b.assetId ? assetName.get(b.assetId) ?? "Removed equipment" : "-",
      title: b.title,
      bookedFor: b.bookedFor,
      startTime: b.startTime.toISOString(),
      endTime: b.endTime.toISOString(),
      status: b.status,
      notes: b.notes,
      addedBy: b.createdById ? names.get(b.createdById) ?? null : null,
    })),
  };
}
export type ResourceData = Awaited<ReturnType<typeof getResourceData>>;

type BookingInput = {
  kind: Kind; resourceId: string; title: string; bookedFor?: string; startTime: string; endTime: string; notes?: string; status?: string;
};

function clean(data: BookingInput) {
  const kind: Kind = data?.kind === "EQUIPMENT" ? "EQUIPMENT" : "FACILITY";
  const resourceId = text(data?.resourceId, 64);
  const title = text(data?.title, 150);
  const start = new Date(String(data?.startTime ?? ""));
  const end = new Date(String(data?.endTime ?? ""));
  if (!resourceId) return { error: kind === "FACILITY" ? "Select a facility." : "Select the equipment." };
  if (!title) return { error: "Purpose / title is required." };
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return { error: "Start and end times are required." };
  if (end <= start) return { error: "End time must be after the start time." };
  const maxDays = kind === "FACILITY" ? 7 : 60;
  if (end.getTime() - start.getTime() > maxDays * 86400000) return { error: `A ${kind === "FACILITY" ? "facility" : "equipment"} booking can last at most ${maxDays} days.` };
  const status = STATUSES.includes(String(data?.status)) ? String(data.status) : "CONFIRMED";
  return { fields: { kind, resourceId, title, bookedFor: text(data?.bookedFor, 120) || null, notes: text(data?.notes, 1000) || null, start, end, status } };
}

type Clean = NonNullable<ReturnType<typeof clean>["fields"]>;
type Tx = Prisma.TransactionClient;

/** Checks the resource belongs to the school and is free; throws UserError otherwise. */
async function assertBookable(tx: Tx, tenantId: string, f: Clean, exceptId?: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"rb:" + f.resourceId}))`;
  let label: string;
  if (f.kind === "FACILITY") {
    const fac = await tx.facility.findFirst({ where: { id: f.resourceId, tenantId }, select: { name: true, status: true } });
    if (!fac) throw new UserError("Facility not found.");
    if (fac.status !== "ACTIVE" && BLOCKING.includes(f.status)) throw new UserError(`${fac.name} is ${fac.status.toLowerCase()} and cannot be booked.`);
    label = fac.name;
  } else {
    const asset = await tx.asset.findFirst({ where: { id: f.resourceId, tenantId }, select: { name: true, status: true } });
    if (!asset) throw new UserError("Equipment not found.");
    if (asset.status !== "ACTIVE" && BLOCKING.includes(f.status)) throw new UserError(`${asset.name} is ${asset.status.toLowerCase()} and cannot be booked.`);
    label = asset.name;
  }
  if (BLOCKING.includes(f.status)) {
    const clash = await tx.resourceBooking.findFirst({
      where: {
        tenantId,
        ...(f.kind === "FACILITY" ? { facilityId: f.resourceId } : { assetId: f.resourceId }),
        status: { in: BLOCKING },
        startTime: { lt: f.end },
        endTime: { gt: f.start },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { title: true, startTime: true, endTime: true },
    });
    if (clash) throw new UserError(`${label} is already booked for "${clash.title}" from ${fmt(clash.startTime)} to ${fmt(clash.endTime)}.`);
  }
  return label;
}

export async function createBooking(data: BookingInput): Promise<BookingResult> {
  try {
    const c = clean(data);
    if (!c.fields) return { success: false, error: c.error! };
    const f = c.fields;
    if (f.end.getTime() < Date.now() - 60 * 60 * 1000 && BLOCKING.includes(f.status)) return { success: false, error: "A new booking cannot end in the past." };
    const actor = await getActor();
    const { id, label } = await prisma.$transaction(async (tx) => {
      const label = await assertBookable(tx, actor.tenantId, f);
      const row = await tx.resourceBooking.create({
        data: {
          tenantId: actor.tenantId,
          ...stampCreate(actor),
          facilityId: f.kind === "FACILITY" ? f.resourceId : null,
          assetId: f.kind === "EQUIPMENT" ? f.resourceId : null,
          title: f.title,
          bookedFor: f.bookedFor,
          startTime: f.start,
          endTime: f.end,
          status: f.status,
          notes: f.notes,
        },
      });
      return { id: row.id, label };
    }, TX);
    await audit(actor, "CREATE", "ResourceBooking", id, { resource: label, kind: f.kind, title: f.title, start: f.start.toISOString(), end: f.end.toISOString() });
    return { success: true, id };
  } catch (e) {
    if (e instanceof UserError) return { success: false, error: e.message };
    console.error("createBooking failed:", e);
    return { success: false, error: "Could not save the booking. Please try again." };
  }
}

export async function updateBooking(id: string, data: BookingInput): Promise<BookingResult> {
  try {
    const c = clean(data);
    if (!c.fields) return { success: false, error: c.error! };
    const f = c.fields;
    const actor = await getActor();
    const label = await prisma.$transaction(async (tx) => {
      const existing = await tx.resourceBooking.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { id: true } });
      if (!existing) throw new UserError("Booking not found.");
      const label = await assertBookable(tx, actor.tenantId, f, existing.id);
      await tx.resourceBooking.updateMany({
        where: { id: existing.id, tenantId: actor.tenantId },
        data: {
          facilityId: f.kind === "FACILITY" ? f.resourceId : null,
          assetId: f.kind === "EQUIPMENT" ? f.resourceId : null,
          title: f.title,
          bookedFor: f.bookedFor,
          startTime: f.start,
          endTime: f.end,
          status: f.status,
          notes: f.notes,
          ...stampUpdate(actor),
        },
      });
      return label;
    }, TX);
    await audit(actor, "UPDATE", "ResourceBooking", String(id), { resource: label, title: f.title, status: f.status, start: f.start.toISOString(), end: f.end.toISOString() });
    return { success: true, id: String(id) };
  } catch (e) {
    if (e instanceof UserError) return { success: false, error: e.message };
    console.error("updateBooking failed:", e);
    return { success: false, error: "Could not save the booking. Please try again." };
  }
}

/** Cancel, confirm or complete (return) a booking. Re-confirming checks for clashes again. */
export async function setBookingStatus(id: string, status: string): Promise<BookingResult> {
  try {
    if (!STATUSES.includes(status)) return { success: false, error: "Unknown status." };
    const actor = await getActor();
    await prisma.$transaction(async (tx) => {
      const b = await tx.resourceBooking.findFirst({ where: { id: String(id), tenantId: actor.tenantId } });
      if (!b) throw new UserError("Booking not found.");
      if (BLOCKING.includes(status) && !BLOCKING.includes(b.status)) {
        await assertBookable(tx, actor.tenantId, {
          kind: b.facilityId ? "FACILITY" : "EQUIPMENT", resourceId: (b.facilityId ?? b.assetId)!, title: b.title,
          bookedFor: b.bookedFor, notes: b.notes, start: b.startTime, end: b.endTime, status,
        }, b.id);
      }
      // Returning equipment early frees it from now on.
      const endNow = status === "COMPLETED" && b.endTime > new Date() && b.startTime < new Date() ? { endTime: new Date() } : {};
      await tx.resourceBooking.updateMany({ where: { id: b.id, tenantId: actor.tenantId }, data: { status, ...endNow, ...stampUpdate(actor) } });
    }, TX);
    await audit(actor, status === "CANCELLED" ? "CANCEL" : "UPDATE", "ResourceBooking", String(id), { status });
    return { success: true, id: String(id) };
  } catch (e) {
    if (e instanceof UserError) return { success: false, error: e.message };
    console.error("setBookingStatus failed:", e);
    return { success: false, error: "Could not update the booking. Please try again." };
  }
}

export async function deleteBooking(id: string): Promise<BookingResult> {
  try {
    const actor = await getActor();
    const b = await prisma.resourceBooking.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { id: true, title: true, status: true } });
    if (!b) return { success: false, error: "Booking not found." };
    await prisma.resourceBooking.deleteMany({ where: { id: b.id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "ResourceBooking", b.id, { title: b.title, status: b.status });
    return { success: true, id: b.id };
  } catch (e) {
    console.error("deleteBooking failed:", e);
    return { success: false, error: "Could not delete the booking." };
  }
}
