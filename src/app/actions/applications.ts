'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { ApplicationStage, Gender, ParentRelationship, Prisma } from '@prisma/client';
import { requireTenantId } from "@/lib/tenant";
import { findOrCreateParent, splitName } from "@/lib/parentAccounts";
import { nextAdmissionNumber, nextApplicationNumber } from "@/lib/admissionNumbers";

// Admissions pages load their data on the client and reload after each change;
// only the server-rendered class list (enrolment counts) needs revalidating.
function revalidateAdmissions() {
  revalidatePath('/dashboard/registration/school-structure/classes');
}

// Header counts for the Admissions layout (cheap counts instead of loading every record).
export async function getAdmissionsSummary() {
  try {
    const tenantId = await requireTenantId();
    const yearStart = new Date(new Date().getFullYear(), 0, 1);
    const [byStage, enrolled, admittedThisYear] = await Promise.all([
      prisma.admissionApplication.groupBy({ by: ['stage'], where: { tenantId }, _count: { _all: true } }),
      prisma.student.count({ where: { tenantId, status: 'ACTIVE' } }),
      prisma.admissionApplication.count({ where: { tenantId, stage: 'ADMITTED', updatedAt: { gte: yearStart } } }),
    ]);
    const n = (st: ApplicationStage) => byStage.find(b => b.stage === st)?._count._all || 0;
    return {
      success: true,
      data: {
        total: byStage.reduce((sum, b) => sum + b._count._all, 0),
        pending: n('APPLIED') + n('REVIEW') + n('INTERVIEW'),
        admitted: n('ADMITTED'),
        admittedThisYear,
        enrolled,
        year: yearStart.getFullYear(),
      },
    };
  } catch (error) {
    console.error('getAdmissionsSummary error:', error);
    return { success: false, error: 'Failed to load admissions summary.' };
  }
}

export async function getApplications() {
  try {
    const tenantId = await requireTenantId();
    const apps = await prisma.admissionApplication.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' }
    });
    return { success: true, data: apps };
  } catch (error: any) {
    console.error("getApplications error:", error);
    return { success: false, error: "Failed to load applications.", data: [] as any[] };
  }
}

// Real classes and their streams, for the application wizards' Grade / Stream pickers.
export async function getApplicationFormOptions() {
  try {
    const tenantId = await requireTenantId();
    const classes = await prisma.class.findMany({
      where: { tenantId },
      select: { name: true, streams: { select: { name: true }, orderBy: { name: 'asc' } } },
      orderBy: { name: 'asc' },
    });
    const grades = classes.map(c => c.name);
    const streams = [...new Set(classes.flatMap(c => c.streams.map(s => s.name)))].sort();
    return { grades, streams };
  } catch {
    return { grades: [] as string[], streams: [] as string[] };
  }
}

type ApplicationInput = { name?: string; grade?: string; parent?: string; phone?: string; email?: string | null; notes?: string | null };

function cleanApplication(data: ApplicationInput) {
  const studentName = String(data.name || "").trim().replace(/\s+/g, " ");
  const grade = String(data.grade || "").trim();
  const parentName = String(data.parent || "").trim();
  const parentPhone = String(data.phone || "").trim();
  const parentEmail = String(data.email || "").trim().toLowerCase() || null;
  if (studentName.split(" ").length < 2) return { error: "Enter the applicant's first and last name." };
  if (!grade) return { error: "Select the grade applied for." };
  if (!parentName || parentName === "N/A") return { error: "Enter a parent or guardian name." };
  if (!/^\+?[\d\s-]{7,20}$/.test(parentPhone)) return { error: "Enter a valid parent phone number." };
  if (parentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) return { error: "Enter a valid parent email." };
  return { data: { studentName, grade, parentName, parentPhone, parentEmail } };
}

export async function createApplication(data: ApplicationInput & { formData?: any }) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanApplication(data);
    if ("error" in v) return { success: false, error: v.error };

    const dup = await prisma.admissionApplication.findFirst({
      where: {
        tenantId,
        studentName: { equals: v.data!.studentName, mode: 'insensitive' },
        parentPhone: v.data!.parentPhone,
        stage: { not: 'REJECTED' },
      },
      select: { admissionNumber: true },
    });
    if (dup) return { success: false, error: `An open application for ${v.data!.studentName} already exists (${dup.admissionNumber}).` };

    const newApp = await prisma.admissionApplication.create({
      data: {
        tenantId,
        admissionNumber: await nextApplicationNumber(tenantId),
        ...v.data!,
        formData: data.formData ?? Prisma.JsonNull,
        stage: 'APPLIED',
      }
    });
    revalidateAdmissions();
    return { success: true, data: newApp };
  } catch (error: any) {
    console.error("createApplication error:", error);
    return { success: false, error: "Failed to submit the application." };
  }
}

// Edit the summary fields shown on the applicant card.
export async function updateApplication(id: string, data: ApplicationInput) {
  try {
    const tenantId = await requireTenantId();
    const app = await prisma.admissionApplication.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!app) return { success: false, error: "Application not found." };
    const v = cleanApplication(data);
    if ("error" in v) return { success: false, error: v.error };
    await prisma.admissionApplication.update({
      where: { id },
      data: { ...v.data!, notes: data.notes === undefined ? undefined : String(data.notes || "").trim() || null },
    });
    revalidateAdmissions();
    return { success: true };
  } catch (error: any) {
    console.error("updateApplication error:", error);
    return { success: false, error: "Failed to update the application." };
  }
}

const GENDERS: Record<string, Gender> = { male: 'MALE', m: 'MALE', female: 'FEMALE', f: 'FEMALE', other: 'OTHER' };

function relationshipOf(value: unknown): ParentRelationship {
  const r = String(value || "").toUpperCase();
  return (Object.values(ParentRelationship) as string[]).includes(r) ? (r as ParentRelationship) : 'GUARDIAN';
}

/**
 * Moves an application through the pipeline. Admitting creates the student record,
 * links (or creates) the parent, and enrolls the student in the matching class/stream
 * for the active academic year, all in one transaction.
 */
export async function updateApplicationStage(id: string, stage: ApplicationStage) {
  try {
    const tenantId = await requireTenantId();
    if (!(Object.values(ApplicationStage) as string[]).includes(stage)) return { success: false, error: "Invalid stage." };
    const app = await prisma.admissionApplication.findFirst({ where: { id, tenantId } });
    if (!app) return { success: false, error: "Application not found." };
    if (app.stage === stage) return { success: true, data: app };

    const fd: any = (app.formData && typeof app.formData === 'object') ? app.formData : {};
    if (fd.admittedStudentId) {
      return {
        success: false,
        error: `${app.studentName} is already admitted (${fd.admittedAdmissionNumber || 'see Directory'}). Manage the student from the Directory or Exit pages.`,
      };
    }

    if (stage !== 'ADMITTED') {
      const updated = await prisma.admissionApplication.update({ where: { id }, data: { stage } });
      revalidateAdmissions();
      return { success: true, data: updated };
    }

    // --- Admission ---
    const gender = GENDERS[String(fd.gender || "").trim().toLowerCase()];
    if (!gender) return { success: false, error: "Record the applicant's gender before admitting." };
    const dob = fd.dob ? new Date(`${String(fd.dob).slice(0, 10)}T00:00:00`) : null;
    if (!dob || isNaN(dob.getTime()) || dob > new Date()) return { success: false, error: "Record a valid date of birth before admitting." };
    // Use the wizard's name fields unless the applicant's name was edited afterwards.
    const wizardName = [fd.firstName, fd.middleName, fd.lastName].map((p: any) => String(p || "").trim()).filter(Boolean).join(" ");
    const fromApp = splitName(app.studentName);
    const useWizard = !!fd.firstName && !!fd.lastName && wizardName.toLowerCase() === app.studentName.toLowerCase();
    const firstName = String(useWizard ? fd.firstName : fromApp.firstName).trim();
    const lastName = String(useWizard ? fd.lastName : fromApp.lastName).trim();
    if (!firstName || !lastName) return { success: false, error: "The applicant needs a first and last name." };

    const [klass, year] = await Promise.all([
      prisma.class.findFirst({
        where: { tenantId, name: { equals: app.grade, mode: 'insensitive' } },
        include: { streams: true },
      }),
      prisma.academicYear.findFirst({ where: { tenantId, isActiveYear: true } }),
    ]);
    const stream = klass
      ? klass.streams.find(s => s.name.toLowerCase() === String(fd.stream || "").toLowerCase()) ||
        (klass.streams.length === 1 ? klass.streams[0] : undefined)
      : undefined;
    const guardian = Array.isArray(fd.guardians) ? fd.guardians.find((g: any) => g?.phone === app.parentPhone) || fd.guardians[0] : null;
    const enrollmentDate = fd.admissionDate ? new Date(`${String(fd.admissionDate).slice(0, 10)}T00:00:00`) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      const parent = await findOrCreateParent(tx, tenantId, {
        name: app.parentName, phone: app.parentPhone, email: app.parentEmail, address: fd.homeAddress || null,
      });
      const student = await tx.student.create({
        data: {
          tenantId,
          firstName,
          lastName,
          admissionNumber: await nextAdmissionNumber(tenantId, tx),
          dateOfBirth: dob,
          gender,
          status: 'ACTIVE',
          enrollmentDate: isNaN(enrollmentDate.getTime()) ? new Date() : enrollmentDate,
          medicalConditions: [
            fd.conditions,
            fd.allergies && `Allergies: ${fd.allergies}`,
            fd.bloodGroup && `Blood group: ${fd.bloodGroup}`,
          ].filter(Boolean).join("; ") || null,
        },
      });
      await tx.studentParent.create({
        data: {
          tenantId, studentId: student.id, parentId: parent.id,
          relationship: relationshipOf(guardian?.relation),
          isEmergencyContact: true, isFinancialSponsor: true, canPickupFromSchool: true,
        },
      });
      if (klass && stream && year) {
        await tx.studentEnrollment.create({
          data: { tenantId, academicYearId: year.id, studentId: student.id, classId: klass.id, streamId: stream.id },
        });
      }
      const updated = await tx.admissionApplication.update({
        where: { id },
        data: {
          stage: 'ADMITTED',
          formData: { ...fd, admittedStudentId: student.id, admittedAdmissionNumber: student.admissionNumber },
        },
      });
      return { updated, student };
    }, { maxWait: 15000, timeout: 30000 });

    revalidateAdmissions();
    const warning = !klass
      ? `No class named "${app.grade}" exists, so the student was not placed in a class.`
      : !stream
        ? `Choose a stream for ${klass.name} in the Directory.`
        : !year
          ? "No active academic year, so the student was not enrolled in a class."
          : undefined;
    return {
      success: true,
      data: result.updated,
      admissionNumber: result.student.admissionNumber,
      message: `Admitted as ${result.student.admissionNumber}.`,
      warning,
    };
  } catch (error: any) {
    console.error('updateApplicationStage error:', error);
    if (error?.code === 'P2002') return { success: false, error: "The parent's phone or email is already used by a different account." };
    return { success: false, error: "Failed to update the application." };
  }
}

// Removes the application record only; an admitted student stays in the Directory.
export async function deleteApplication(id: string) {
  try {
    const tenantId = await requireTenantId();
    const res = await prisma.admissionApplication.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) return { success: false, error: "Application not found." };
    revalidateAdmissions();
    return { success: true };
  } catch (error: any) {
    console.error("deleteApplication error:", error);
    return { success: false, error: "Failed to delete the application." };
  }
}
