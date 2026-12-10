"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { fail, okData, text, errMsg, findStudent, type Result } from "../_lib/server";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const include = {
  student: {
    select: {
      id: true, firstName: true, lastName: true, admissionNumber: true,
      enrollments: {
        select: { class: { select: { name: true } } },
        orderBy: { academicYear: { startDate: "desc" as const } },
        take: 1,
      },
    },
  },
};

async function loadRecord(tenantId: string, id: string) {
  return prisma.medicalRecord.findFirst({ where: { id, tenantId }, include });
}
export type MedicalRecordView = NonNullable<Awaited<ReturnType<typeof loadRecord>>>;

export async function getMedicalRecords() {
  const tenantId = await requireTenantId();
  return prisma.medicalRecord.findMany({ where: { tenantId }, include, orderBy: { createdAt: "desc" } });
}

export async function getStudents() {
  const tenantId = await requireTenantId();
  return prisma.student.findMany({
    where: { tenantId, status: "ACTIVE" },
    select: {
      id: true, firstName: true, lastName: true, admissionNumber: true,
      enrollments: { select: { class: { select: { name: true } } }, orderBy: { academicYear: { startDate: "desc" } }, take: 1 },
      medicalRecord: { select: { id: true } },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

type RecordInput = { studentId?: string; bloodGroup?: string; allergies?: string; conditions?: string; immunizations?: string; notes?: string };

function clean(data: RecordInput) {
  const bloodGroup = text(data?.bloodGroup, 5).toUpperCase();
  if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) return { error: "Blood group must be one of " + BLOOD_GROUPS.join(", ") + "." };
  const fields = {
    bloodGroup: bloodGroup || null,
    allergies: text(data?.allergies, 1000) || null,
    conditions: text(data?.conditions, 1000) || null,
    immunizations: text(data?.immunizations, 1000) || null,
    notes: text(data?.notes, 4000) || null,
  };
  return { fields };
}

export async function createMedicalRecord(data: RecordInput): Promise<Result<MedicalRecordView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const student = await findStudent(actor.tenantId, text(data?.studentId, 64));
    if (!student) return fail("Select a student.");
    const existing = await prisma.medicalRecord.findFirst({ where: { studentId: student.id }, select: { id: true } });
    if (existing) return fail("This student already has a medical record. Edit it instead.");
    const row = await prisma.medicalRecord.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), studentId: student.id, ...c.fields },
      include,
    });
    await audit(actor, "CREATE", "MedicalRecord", row.id, { student: `${student.firstName} ${student.lastName}` });
    return okData(row);
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function updateMedicalRecord(id: string, data: RecordInput): Promise<Result<MedicalRecordView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const res = await prisma.medicalRecord.updateMany({
      where: { id: String(id), tenantId: actor.tenantId },
      data: { ...c.fields, ...stampUpdate(actor) },
    });
    if (!res.count) return fail("Medical record not found.");
    // Field names only: medical details stay out of the audit log.
    await audit(actor, "UPDATE", "MedicalRecord", String(id), { changed: Object.keys(c.fields) });
    return okData((await loadRecord(actor.tenantId, String(id)))!);
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function deleteMedicalRecord(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const row = await prisma.medicalRecord.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { studentId: true } });
    if (!row) return fail("Medical record not found.");
    await prisma.medicalRecord.deleteMany({ where: { id: String(id), tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "MedicalRecord", String(id), { studentId: row.studentId });
    return okData(undefined);
  } catch (e) {
    return fail(errMsg(e));
  }
}
