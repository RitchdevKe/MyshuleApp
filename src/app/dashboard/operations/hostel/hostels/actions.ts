"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";

const TYPES = ["BOYS", "GIRLS", "MIXED"];
const STATUSES = ["ACTIVE", "INACTIVE", "MAINTENANCE"];

export async function getHostels() {
  const actor = await getActor();
  return await prisma.hostel.findMany({
    where: { tenantId: actor.tenantId },
    include: { _count: { select: { allocations: { where: { status: "ACTIVE" } } } } },
    orderBy: { createdAt: "desc" },
  });
}

type HostelInput = { name: string; type: string; capacity: number; warden?: string; status: string; feePerTerm?: number | string | null };

function validate(data: HostelInput): string | null {
  if (!data.name?.trim()) return "Hostel name is required.";
  if (!TYPES.includes(data.type)) return "Choose a valid hostel type.";
  if (!Number.isInteger(Number(data.capacity)) || Number(data.capacity) < 0) return "Capacity must be a whole number of 0 or more.";
  if (data.status && !STATUSES.includes(data.status)) return "Choose a valid status.";
  const fee = data.feePerTerm === "" || data.feePerTerm == null ? null : Number(data.feePerTerm);
  if (fee !== null && (!Number.isFinite(fee) || fee < 0)) return "Boarding fee must be 0 or more (leave blank for no fee).";
  return null;
}

type Res<T = unknown> = { success: true; data: T } | { success: false; error: string };
function fail(e: unknown): { success: false; error: string } {
  return { success: false, error: e instanceof Error ? e.message : "Something went wrong." };
}

export async function createHostel(data: HostelInput): Promise<Res<any>> {
  try { return { success: true, data: await createHostelImpl(data) }; } catch (e) { return fail(e); }
}
export async function updateHostel(id: string, data: HostelInput): Promise<Res<any>> {
  try { return { success: true, data: await updateHostelImpl(id, data) }; } catch (e) { return fail(e); }
}
export async function deleteHostel(id: string): Promise<Res<null>> {
  try { await deleteHostelImpl(id); return { success: true, data: null }; } catch (e) { return fail(e); }
}

async function createHostelImpl(data: HostelInput) {
  const err = validate(data);
  if (err) throw new Error(err);
  const actor = await getActor();
  const name = data.name.trim();
  const dup = await prisma.hostel.findFirst({ where: { tenantId: actor.tenantId, name: { equals: name, mode: "insensitive" } } });
  if (dup) throw new Error(`A hostel named "${name}" already exists.`);
  const hostel = await prisma.hostel.create({
    data: {
      tenantId: actor.tenantId,
      ...stampCreate(actor),
      name,
      type: data.type,
      capacity: Number(data.capacity),
      warden: data.warden?.trim() || null,
      feePerTerm: data.feePerTerm === "" || data.feePerTerm == null ? null : Number(data.feePerTerm),
      status: data.status || "ACTIVE",
    },
  });
  await audit(actor, "CREATE", "Hostel", hostel.id, { name });
  revalidatePath("/dashboard/operations/hostel", "layout");
  return hostel;
}

async function updateHostelImpl(id: string, data: HostelInput) {
  const err = validate(data);
  if (err) throw new Error(err);
  const actor = await getActor();
  const name = data.name.trim();
  const dup = await prisma.hostel.findFirst({ where: { tenantId: actor.tenantId, id: { not: id }, name: { equals: name, mode: "insensitive" } } });
  if (dup) throw new Error(`A hostel named "${name}" already exists.`);
  const res = await prisma.hostel.updateMany({
    where: { id, tenantId: actor.tenantId },
    data: {
      name,
      type: data.type,
      capacity: Number(data.capacity),
      warden: data.warden?.trim() || null,
      feePerTerm: data.feePerTerm === "" || data.feePerTerm == null ? null : Number(data.feePerTerm),
      status: data.status,
      ...stampUpdate(actor),
    },
  });
  if (res.count === 0) throw new Error("Hostel not found.");
  await audit(actor, "UPDATE", "Hostel", id, { name });
  revalidatePath("/dashboard/operations/hostel", "layout");
  return await prisma.hostel.findFirst({ where: { id, tenantId: actor.tenantId } });
}

async function deleteHostelImpl(id: string) {
  const actor = await getActor();
  const hostel = await prisma.hostel.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!hostel) throw new Error("Hostel not found.");
  const active = await prisma.hostelAllocation.count({ where: { tenantId: actor.tenantId, hostelId: id, status: "ACTIVE" } });
  if (active > 0) throw new Error(`Cannot delete: ${active} student(s) are still allocated here. Vacate them first.`);
  await prisma.$transaction([
    // Vacated allocations only hold history; they would block the delete (no cascade on hostel).
    prisma.hostelAllocation.deleteMany({ where: { tenantId: actor.tenantId, hostelId: id, status: { not: "ACTIVE" } } }),
    prisma.hostel.deleteMany({ where: { id, tenantId: actor.tenantId } }),
  ]);
  await audit(actor, "DELETE", "Hostel", id, { name: hostel.name });
  revalidatePath("/dashboard/operations/hostel", "layout");
}
