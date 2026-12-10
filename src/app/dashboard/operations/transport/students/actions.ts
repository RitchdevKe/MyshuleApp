"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, audit } from "@/lib/ownership";

type TripType = "TWO_WAY" | "ONE_WAY_MORNING" | "ONE_WAY_EVENING";
const TRIP_TYPES: TripType[] = ["TWO_WAY", "ONE_WAY_MORNING", "ONE_WAY_EVENING"];
const TX = { maxWait: 15000, timeout: 30000 };

export async function getTransportAssignments() {
  const actor = await getActor();
  const assignments = await prisma.transportAssignment.findMany({
    where: { route: { tenantId: actor.tenantId }, student: { tenantId: actor.tenantId } },
    include: {
      route: true,
      student: {
        include: {
          enrollments: { include: { class: true }, take: 1, orderBy: { academicYear: { startDate: "desc" } } },
          parents: { include: { parent: true }, take: 1 },
        },
      },
    },
    orderBy: { student: { firstName: "asc" } },
  });

  return assignments.map((assignment) => {
    const student = assignment.student;
    const primaryParent = student.parents[0]?.parent;
    return {
      assignmentId: assignment.id,
      id: student.admissionNumber || student.id,
      name: `${student.firstName} ${student.lastName}`,
      grade: student.enrollments[0]?.class?.name || "N/A",
      route: assignment.route.routeName,
      stop: assignment.pickupPoint,
      tripType: assignment.tripType,
      guardian: primaryParent ? `${primaryParent.firstName} ${primaryParent.lastName}` : "N/A",
      phone: primaryParent?.phonePrimary || "N/A",
      status: student.status === "ACTIVE" ? "Active" : "Inactive",
    };
  });
}

/** Routes of the signed-in school, with seats used / vehicle capacity. */
export async function getRoutesData() {
  const actor = await getActor();
  const [routes, vehicles] = await Promise.all([
    prisma.transportRoute.findMany({
      where: { tenantId: actor.tenantId },
      select: { id: true, routeName: true, vehiclePlate: true, _count: { select: { assignments: true } } },
      orderBy: { routeName: "asc" },
    }),
    prisma.vehicle.findMany({ where: { tenantId: actor.tenantId }, select: { registrationNumber: true, capacity: true } }),
  ]);
  return routes.map((r) => ({
    id: r.id,
    name: r.routeName,
    vehiclePlate: r.vehiclePlate,
    assigned: r._count.assignments,
    capacity: vehicles.find((v) => v.registrationNumber === r.vehiclePlate)?.capacity ?? null,
  }));
}

export async function getUnassignedStudents() {
  const actor = await getActor();
  const students = await prisma.student.findMany({
    where: { tenantId: actor.tenantId, status: "ACTIVE", transportAssignments: { none: {} } },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return students.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, admissionNumber: s.admissionNumber }));
}

export async function assignStudent(studentId: string, routeId: string, pickupPoint: string, tripType: TripType): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const stop = pickupPoint?.trim();
    if (!studentId || !routeId) throw new Error("Choose a student and a route.");
    if (!stop) throw new Error("Pickup point is required.");
    if (!TRIP_TYPES.includes(tripType)) throw new Error("Choose a valid trip type.");
    const actor = await getActor();
    const t = actor.tenantId;
    const id = await prisma.$transaction(async (tx) => {
      const [student, route] = await Promise.all([
        tx.student.findFirst({ where: { id: studentId, tenantId: t }, select: { id: true, status: true, firstName: true, lastName: true } }),
        tx.transportRoute.findFirst({ where: { id: routeId, tenantId: t } }),
      ]);
      if (!student) throw new Error("Student not found.");
      if (student.status !== "ACTIVE") throw new Error("Only active students can be assigned transport.");
      if (!route) throw new Error("Route not found.");
      // Lock the route so two assignments can't take the last seat together.
      await tx.$executeRaw`SELECT id FROM "TransportRoute" WHERE id = ${route.id} FOR UPDATE`;
      const already = await tx.transportAssignment.findFirst({ where: { studentId }, include: { route: { select: { routeName: true } } } });
      if (already) throw new Error(`${student.firstName} ${student.lastName} is already on route ${already.route.routeName}. Remove that first.`);
      if (route.vehiclePlate) {
        const vehicle = await tx.vehicle.findFirst({ where: { tenantId: t, registrationNumber: route.vehiclePlate } });
        if (vehicle) {
          const seats = await tx.transportAssignment.count({ where: { routeId } });
          if (seats >= vehicle.capacity) throw new Error(`Vehicle ${vehicle.registrationNumber} is full (${seats}/${vehicle.capacity} seats).`);
        }
      }
      const created = await tx.transportAssignment.create({ data: { ...stampCreate(actor), studentId, routeId, pickupPoint: stop, tripType } });
      return created.id;
    }, TX);
    await audit(actor, "CREATE", "TransportAssignment", id, { studentId, routeId, pickupPoint: stop });
    revalidatePath("/dashboard/operations/transport", "layout");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to assign student." };
  }
}

export async function removeAssignment(assignmentId: string): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const actor = await getActor();
    const a = await prisma.transportAssignment.findFirst({ where: { id: assignmentId, route: { tenantId: actor.tenantId } } });
    if (!a) throw new Error("Assignment not found.");
    await prisma.transportAssignment.deleteMany({ where: { id: assignmentId, route: { tenantId: actor.tenantId } } });
    await audit(actor, "DELETE", "TransportAssignment", assignmentId, { studentId: a.studentId, routeId: a.routeId });
    revalidatePath("/dashboard/operations/transport", "layout");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to remove assignment." };
  }
}
