"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";
import { fail, okData, text, errMsg, parseDate, studentOptions, findStudent, latestEnrollment, type Result } from "../_lib/server";

const PATH = "/dashboard/operations/health/visits";
const STATUSES = ["PENDING", "COMPLETED", "REFERRED"];

const include = { student: { select: { firstName: true, lastName: true, admissionNumber: true, ...latestEnrollment } } };

type VisitRow = {
  id: string; studentId: string; visitDate: Date; reason: string; diagnosis: string | null; treatment: string | null;
  handledBy: string | null; status: string; createdAt: Date; updatedAt: Date; createdById: string | null;
  student: { firstName: string; lastName: string; admissionNumber: string; enrollments: { class: { name: string } }[] };
};

function view(v: VisitRow, names?: Map<string, string>) {
  return {
    id: v.id,
    studentId: v.studentId,
    studentName: `${v.student.firstName} ${v.student.lastName}`,
    grade: v.student.enrollments[0]?.class?.name ?? `ADM-${v.student.admissionNumber}`,
    visitDate: v.visitDate.toISOString(),
    reason: v.reason,
    diagnosis: v.diagnosis,
    treatment: v.treatment,
    handledBy: v.handledBy,
    status: v.status,
    addedBy: v.createdById ? names?.get(v.createdById) ?? null : null,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}
export type VisitView = ReturnType<typeof view>;

export async function getClinicVisits(studentId?: string) {
  const tenantId = await requireTenantId();
  const visits = await prisma.clinicVisit.findMany({
    where: { tenantId, ...(studentId ? { studentId } : {}) },
    include,
    orderBy: { visitDate: "desc" },
  });
  const names = await userNames(tenantId, visits.map((v) => v.createdById));
  return visits.map((v) => view(v, names));
}

export async function getVisitStats() {
  const tenantId = await requireTenantId();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const [byStatus, todayVisits] = await Promise.all([
    prisma.clinicVisit.groupBy({ by: ["status"], where: { tenantId }, _count: { _all: true } }),
    prisma.clinicVisit.count({ where: { tenantId, visitDate: { gte: todayStart } } }),
  ]);
  const count = (s: string) => byStatus.find((b) => b.status === s)?._count._all ?? 0;
  return {
    totalVisits: byStatus.reduce((n, b) => n + b._count._all, 0),
    pendingVisits: count("PENDING"),
    completedVisits: count("COMPLETED"),
    referredVisits: count("REFERRED"),
    todayVisits,
  };
}

export async function getStudentsForDropdown() {
  return studentOptions(await requireTenantId());
}

type VisitInput = {
  studentId?: string; visitDate?: string; reason?: string; diagnosis?: string; treatment?: string; handledBy?: string; status?: string;
};

function clean(data: VisitInput) {
  const reason = text(data?.reason, 300);
  if (!reason) return { error: "Reason / symptom is required." };
  const visitDate = data?.visitDate ? parseDate(data.visitDate) : new Date();
  if (!visitDate) return { error: "Visit date is not valid." };
  if (visitDate.getTime() > Date.now() + 60 * 60 * 1000) return { error: "Visit date cannot be in the future." };
  return {
    fields: {
      visitDate,
      reason,
      diagnosis: text(data?.diagnosis, 300) || null,
      treatment: text(data?.treatment, 300) || null,
      handledBy: text(data?.handledBy, 120) || null,
      status: STATUSES.includes(String(data?.status)) ? String(data.status) : "PENDING",
    },
  };
}

export async function createClinicVisit(data: VisitInput): Promise<Result<VisitView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const student = await findStudent(actor.tenantId, text(data?.studentId, 64));
    if (!student) return fail("Select a student.");
    const row = await prisma.clinicVisit.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), studentId: student.id, ...c.fields },
      include,
    });
    await audit(actor, "CREATE", "ClinicVisit", row.id, { student: `${student.firstName} ${student.lastName}`, reason: row.reason, status: row.status });
    revalidatePath(PATH);
    return okData(view(row, new Map([[actor.userId, actor.name]])));
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function updateClinicVisit(id: string, data: VisitInput): Promise<Result<VisitView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const res = await prisma.clinicVisit.updateMany({
      where: { id: String(id), tenantId: actor.tenantId },
      data: { ...c.fields, ...stampUpdate(actor) },
    });
    if (!res.count) return fail("Visit not found.");
    await audit(actor, "UPDATE", "ClinicVisit", String(id), { reason: c.fields.reason, status: c.fields.status });
    const row = await prisma.clinicVisit.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, include });
    const names = await userNames(actor.tenantId, [row!.createdById]);
    revalidatePath(PATH);
    return okData(view(row!, names));
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function deleteClinicVisit(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const row = await prisma.clinicVisit.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { reason: true, studentId: true } });
    if (!row) return fail("Visit not found.");
    await prisma.clinicVisit.deleteMany({ where: { id: String(id), tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "ClinicVisit", String(id), { studentId: row.studentId, reason: row.reason });
    revalidatePath(PATH);
    return okData(undefined);
  } catch (e) {
    return fail(errMsg(e));
  }
}
