"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { fail, okData, text, errMsg, studentOptions, findStudent, latestEnrollment, type Result } from "../_lib/server";

const PATH = "/dashboard/operations/health/emergency";
const include = { student: { select: { firstName: true, lastName: true, ...latestEnrollment } } };

type ContactRow = {
  id: string; studentId: string; name: string; relationship: string; phoneNumber: string; alternativePhone: string | null;
  email: string | null; priority: number; createdAt: Date;
  student: { firstName: string; lastName: string; enrollments: { class: { name: string } }[] };
};
const view = (c: ContactRow) => ({
  id: c.id,
  studentId: c.studentId,
  studentName: `${c.student.firstName} ${c.student.lastName}`,
  grade: c.student.enrollments[0]?.class?.name ?? "N/A",
  name: c.name,
  relationship: c.relationship,
  phoneNumber: c.phoneNumber,
  alternativePhone: c.alternativePhone,
  email: c.email,
  priority: c.priority,
  createdAt: c.createdAt.toISOString(),
});
export type ContactView = ReturnType<typeof view>;

export async function getEmergencyContacts() {
  const tenantId = await requireTenantId();
  const contacts = await prisma.emergencyContact.findMany({
    where: { tenantId },
    include,
    orderBy: [{ createdAt: "desc" }],
  });
  return contacts.map(view);
}

export async function getEmergencyStats() {
  const tenantId = await requireTenantId();
  const [totalContacts, covered, totalStudents] = await Promise.all([
    prisma.emergencyContact.count({ where: { tenantId } }),
    prisma.emergencyContact.groupBy({ by: ["studentId"], where: { tenantId, student: { status: "ACTIVE" } } }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
  ]);
  return { totalContacts, studentsWithContacts: covered.length, totalStudents };
}

export async function getStudentsForDropdown() {
  return studentOptions(await requireTenantId());
}

type ContactInput = {
  studentId?: string; name?: string; relationship?: string; phoneNumber?: string; alternativePhone?: string; email?: string; priority?: number;
};

const PHONE = /^\+?[0-9 ()-]{7,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(data: ContactInput) {
  const name = text(data?.name, 120);
  const relationship = text(data?.relationship, 60);
  const phoneNumber = text(data?.phoneNumber, 30);
  const alternativePhone = text(data?.alternativePhone, 30);
  const email = text(data?.email, 120);
  if (!name) return { error: "Contact name is required." };
  if (!relationship) return { error: "Relationship is required." };
  if (!PHONE.test(phoneNumber)) return { error: "Enter a valid phone number." };
  if (alternativePhone && !PHONE.test(alternativePhone)) return { error: "Alternative phone is not valid." };
  if (email && !EMAIL.test(email)) return { error: "Email is not valid." };
  const priority = Math.round(Number(data?.priority) || 1);
  if (priority < 1 || priority > 9) return { error: "Priority must be between 1 and 9." };
  return { fields: { name, relationship, phoneNumber, alternativePhone: alternativePhone || null, email: email || null, priority } };
}

export async function createEmergencyContact(data: ContactInput): Promise<Result<ContactView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const student = await findStudent(actor.tenantId, text(data?.studentId, 64));
    if (!student) return fail("Select a student.");
    const row = await prisma.emergencyContact.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), studentId: student.id, ...c.fields },
      include,
    });
    await audit(actor, "CREATE", "EmergencyContact", row.id, { student: `${student.firstName} ${student.lastName}`, name: row.name, relationship: row.relationship });
    revalidatePath(PATH);
    return okData(view(row));
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function updateEmergencyContact(id: string, data: ContactInput): Promise<Result<ContactView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const res = await prisma.emergencyContact.updateMany({
      where: { id: String(id), tenantId: actor.tenantId },
      data: { ...c.fields, ...stampUpdate(actor) },
    });
    if (!res.count) return fail("Contact not found.");
    await audit(actor, "UPDATE", "EmergencyContact", String(id), { name: c.fields.name, relationship: c.fields.relationship });
    const row = await prisma.emergencyContact.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, include });
    revalidatePath(PATH);
    return okData(view(row!));
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function deleteEmergencyContact(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const row = await prisma.emergencyContact.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { name: true, studentId: true } });
    if (!row) return fail("Contact not found.");
    await prisma.emergencyContact.deleteMany({ where: { id: String(id), tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "EmergencyContact", String(id), { studentId: row.studentId, name: row.name });
    revalidatePath(PATH);
    return okData(undefined);
  } catch (e) {
    return fail(errMsg(e));
  }
}
