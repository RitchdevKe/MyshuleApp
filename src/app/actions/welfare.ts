'use server';

import prisma from '@/lib/prisma';
import { SeverityLevel } from '@prisma/client';
import { getActor, stampCreate, stampUpdate, audit } from '@/lib/ownership';

// Used by Registration > Admissions > Welfare. Every query is scoped to the signed-in school;
// every write is stamped (createdById/updatedById/department) and audited.


export async function getStudentWelfare() {
  try {
    const { tenantId } = await getActor();
    const students = await prisma.student.findMany({
      where: { tenantId, status: 'ACTIVE' },
      include: {
        disciplinaryIncidents: { where: { tenantId }, orderBy: { incidentDate: 'desc' }, take: 5 },
        attendanceRecords: { orderBy: { id: 'desc' }, take: 30 },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    return { success: true, data: students };
  } catch (error: any) {
    console.error("getStudentWelfare error:", error);
    return { success: false, error: "Failed to load welfare records.", data: [] as any[] };
  }
}

type IncidentInput = { description: string; severity: string; actionTaken?: string };

function cleanIncident(data: IncidentInput) {
  const description = String(data?.description || "").trim();
  if (!description) return { error: "Describe the incident." };
  if (description.length > 2000) return { error: "Keep the description under 2000 characters." };
  const severity = String(data?.severity || "").toUpperCase();
  if (!(Object.values(SeverityLevel) as string[]).includes(severity)) return { error: "Select a severity." };
  return { data: { description, severity: severity as SeverityLevel, actionTaken: String(data?.actionTaken || "").trim() || null } };
}

// The incident is reported by the signed-in user's staff profile in this school;
// if they have none (e.g. a system admin), the school's first active staff member is used.
async function reporterFor(tenantId: string, userId: string) {
  const own = await prisma.staff.findFirst({ where: { tenantId, userId }, select: { id: true } });
  return own || prisma.staff.findFirst({ where: { tenantId, status: 'ACTIVE' }, orderBy: { hireDate: 'asc' }, select: { id: true } });
}

export async function logDisciplinaryIncident(data: IncidentInput & { studentId: string }) {
  try {
    const actor = await getActor();
    const v = cleanIncident(data);
    if ("error" in v) return { success: false, error: v.error };
    const student = await prisma.student.findFirst({ where: { id: String(data?.studentId || ""), tenantId: actor.tenantId }, select: { id: true, firstName: true, lastName: true } });
    if (!student) return { success: false, error: "Student not found." };
    const reporter = await reporterFor(actor.tenantId, actor.userId);
    if (!reporter) return { success: false, error: "Add at least one staff member before logging incidents." };
    const incident = await prisma.disciplinaryIncident.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), studentId: student.id, reportedById: reporter.id, incidentDate: new Date(), ...v.data! },
    });
    await audit(actor, "CREATE", "DisciplinaryIncident", incident.id, { student: `${student.firstName} ${student.lastName}`, severity: incident.severity, source: "admissions-welfare" });
    return { success: true, data: incident };
  } catch (error: any) {
    console.error("logDisciplinaryIncident error:", error);
    return { success: false, error: "Failed to log the incident." };
  }
}

export async function updateMedicalConditions(studentId: string, medicalConditions: string) {
  try {
    const actor = await getActor();
    const res = await prisma.student.updateMany({
      where: { id: studentId, tenantId: actor.tenantId },
      data: { medicalConditions: String(medicalConditions || "").trim() || null },
    });
    if (res.count === 0) return { success: false, error: "Student not found." };
    await audit(actor, "UPDATE", "Student", studentId, { changed: ["medicalConditions"] });
    return { success: true };
  } catch (error: any) {
    console.error("updateMedicalConditions error:", error);
    return { success: false, error: "Failed to update medical conditions." };
  }
}

export async function updateDisciplinaryIncident(id: string, data: IncidentInput) {
  try {
    const actor = await getActor();
    const v = cleanIncident(data);
    if ("error" in v) return { success: false, error: v.error };
    const res = await prisma.disciplinaryIncident.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...v.data!, ...stampUpdate(actor) } });
    if (res.count === 0) return { success: false, error: "Incident not found." };
    await audit(actor, "UPDATE", "DisciplinaryIncident", id, { severity: v.data!.severity, source: "admissions-welfare" });
    return { success: true };
  } catch (error: any) {
    console.error("updateDisciplinaryIncident error:", error);
    return { success: false, error: "Failed to update the incident." };
  }
}

export async function deleteDisciplinaryIncident(id: string) {
  try {
    const actor = await getActor();
    const res = await prisma.disciplinaryIncident.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (res.count === 0) return { success: false, error: "Incident not found." };
    await audit(actor, "DELETE", "DisciplinaryIncident", id, { source: "admissions-welfare" });
    return { success: true };
  } catch (error: any) {
    console.error("deleteDisciplinaryIncident error:", error);
    return { success: false, error: "Failed to delete the incident." };
  }
}
