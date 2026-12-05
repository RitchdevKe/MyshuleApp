'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { Gender, ParentRelationship, StudentStatus } from '@prisma/client';
import { requireTenantId } from "@/lib/tenant";
import { nextAdmissionNumber } from "@/lib/admissionNumbers";

// The directory page loads its data on the client and reloads after each save,
// so only server-rendered pages that show enrolment counts need revalidating.
const DIRECTORY_PATHS = ["/dashboard/registration/school-structure/classes"];

function revalidateDirectory() {
  DIRECTORY_PATHS.forEach((p) => revalidatePath(p));
}

async function activeYear(tenantId: string) {
  return (
    (await prisma.academicYear.findFirst({ where: { tenantId, isActiveYear: true } })) ||
    (await prisma.academicYear.findFirst({ where: { tenantId }, orderBy: { startDate: "desc" } }))
  );
}

export async function getStudentsDirectory() {
  try {
    const tenantId = await requireTenantId();
    const students = await prisma.student.findMany({
      where: { tenantId },
      include: {
        enrollments: {
          include: { class: { include: { branch: true } }, stream: true, academicYear: true },
          orderBy: { academicYear: { startDate: 'desc' } },
          take: 1
        },
        parents: { include: { parent: true } }
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }]
    });
    return { success: true, data: students };
  } catch (error: any) {
    console.error("getStudentsDirectory error:", error);
    return { success: false, error: "Failed to load students.", data: [] as any[] };
  }
}

// Classes/streams and parents the student form can pick from.
export async function getStudentFormOptions() {
  const tenantId = await requireTenantId();
  const [classes, parents, year] = await Promise.all([
    prisma.class.findMany({
      where: { tenantId },
      include: { streams: { orderBy: { name: 'asc' } } },
      orderBy: { name: 'asc' },
    }),
    prisma.parent.findMany({
      where: { tenantId },
      select: { id: true, firstName: true, lastName: true, phonePrimary: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    }),
    activeYear(tenantId),
  ]);
  return { classes, parents, activeYear: year ? { id: year.id, name: year.name } : null };
}

export type StudentInput = {
  firstName: string;
  lastName: string;
  admissionNumber?: string;
  dateOfBirth: string;
  gender: string;
  enrollmentDate?: string;
  status?: string;
  medicalConditions?: string;
  streamId?: string;
  parentId?: string;
  relationship?: string;
};

function validateStudent(data: StudentInput) {
  const firstName = String(data.firstName || "").trim();
  const lastName = String(data.lastName || "").trim();
  if (!firstName || !lastName) return { error: "First and last name are required." };
  const dob = new Date(`${data.dateOfBirth}T00:00:00`);
  if (!data.dateOfBirth || isNaN(dob.getTime())) return { error: "Enter a valid date of birth." };
  if (dob > new Date()) return { error: "Date of birth cannot be in the future." };
  const gender = String(data.gender || "").toUpperCase();
  if (!(Object.values(Gender) as string[]).includes(gender)) return { error: "Select a gender." };
  const enrollmentDate = data.enrollmentDate ? new Date(`${data.enrollmentDate}T00:00:00`) : new Date();
  if (isNaN(enrollmentDate.getTime())) return { error: "Enter a valid admission date." };
  const status = String(data.status || "ACTIVE").toUpperCase();
  if (!(Object.values(StudentStatus) as string[]).includes(status)) return { error: "Select a valid status." };
  const relationship = String(data.relationship || "GUARDIAN").toUpperCase();
  if (!(Object.values(ParentRelationship) as string[]).includes(relationship)) return { error: "Select a valid relationship." };
  return {
    data: {
      firstName,
      lastName,
      dateOfBirth: dob,
      gender: gender as Gender,
      enrollmentDate,
      status: status as StudentStatus,
      medicalConditions: String(data.medicalConditions || "").trim() || null,
    },
    relationship: relationship as ParentRelationship,
  };
}

// Puts the student in the given stream for the active academic year (or removes that enrollment).
async function setEnrollment(tenantId: string, studentId: string, streamId?: string) {
  const year = await activeYear(tenantId);
  if (!year) return streamId ? "Create an academic year before assigning a class." : null;
  if (!streamId) return null;
  const stream = await prisma.stream.findFirst({ where: { id: streamId, tenantId }, select: { id: true, classId: true } });
  if (!stream) return "Select a valid class and stream.";
  await prisma.studentEnrollment.upsert({
    where: { academicYearId_studentId: { academicYearId: year.id, studentId } },
    update: { classId: stream.classId, streamId: stream.id },
    create: { tenantId, academicYearId: year.id, studentId, classId: stream.classId, streamId: stream.id },
  });
  return null;
}

async function setPrimaryParent(tenantId: string, studentId: string, parentId: string | undefined, relationship: ParentRelationship) {
  if (!parentId) return null;
  const parent = await prisma.parent.findFirst({ where: { id: parentId, tenantId }, select: { id: true } });
  if (!parent) return "Select a valid parent.";
  await prisma.studentParent.upsert({
    where: { studentId_parentId: { studentId, parentId } },
    update: { relationship },
    create: { tenantId, studentId, parentId, relationship, isEmergencyContact: true, isFinancialSponsor: true, canPickupFromSchool: true },
  });
  return null;
}

export async function createStudent(data: StudentInput) {
  try {
    const tenantId = await requireTenantId();
    const v = validateStudent(data);
    if ("error" in v) return { success: false, error: v.error };
    const admissionNumber = String(data.admissionNumber || "").trim() || (await nextAdmissionNumber(tenantId));
    const dup = await prisma.student.findFirst({ where: { tenantId, admissionNumber }, select: { id: true } });
    if (dup) return { success: false, error: `Admission number ${admissionNumber} is already in use.` };
    if (data.streamId && !(await activeYear(tenantId))) {
      return { success: false, error: "Create an academic year before assigning a class." };
    }

    const student = await prisma.student.create({ data: { tenantId, admissionNumber, ...v.data! } });
    const problem =
      (await setEnrollment(tenantId, student.id, data.streamId)) ||
      (await setPrimaryParent(tenantId, student.id, data.parentId, v.relationship!));
    revalidateDirectory();
    if (problem) return { success: true, data: student, warning: `Student saved, but: ${problem}` };
    return { success: true, data: student };
  } catch (error: any) {
    if (error?.code === "P2002") return { success: false, error: "That admission number is already in use." };
    console.error("Error creating student:", error);
    return { success: false, error: "Failed to create student." };
  }
}

export async function updateStudent(id: string, data: StudentInput) {
  try {
    const tenantId = await requireTenantId();
    const existing = await prisma.student.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!existing) return { success: false, error: "Student not found." };
    const v = validateStudent(data);
    if ("error" in v) return { success: false, error: v.error };
    const admissionNumber = String(data.admissionNumber || "").trim();
    if (!admissionNumber) return { success: false, error: "Admission number is required." };
    const dup = await prisma.student.findFirst({ where: { tenantId, admissionNumber, id: { not: id } }, select: { id: true } });
    if (dup) return { success: false, error: `Admission number ${admissionNumber} is already in use.` };

    await prisma.student.update({ where: { id }, data: { admissionNumber, ...v.data! } });
    const problem =
      (await setEnrollment(tenantId, id, data.streamId)) ||
      (await setPrimaryParent(tenantId, id, data.parentId, v.relationship!));
    revalidateDirectory();
    if (problem) return { success: false, error: `Details saved, but: ${problem}` };
    return { success: true };
  } catch (error: any) {
    console.error("Error updating student:", error);
    return { success: false, error: "Failed to update student." };
  }
}

// Hard delete is only for records entered by mistake. Students with any school history
// must be exited (transferred / alumni) instead, so finance and academic records are kept.
export async function deleteStudent(id: string) {
  try {
    const tenantId = await requireTenantId();
    const student = await prisma.student.findFirst({
      where: { id, tenantId },
      include: {
        _count: {
          select: {
            invoices: true, payments: true, examResults: true, attendanceRecords: true,
            reportCards: true, disciplinaryIncidents: true, documents: true, clinicVisits: true,
          },
        },
      },
    });
    if (!student) return { success: false, error: "Student not found." };
    const history = Object.entries(student._count).filter(([, n]) => n > 0);
    if (history.length > 0) {
      const what = history.map(([k, n]) => `${n} ${k.replace(/([A-Z])/g, " $1").toLowerCase()}`).join(", ");
      return {
        success: false,
        error: `Cannot delete ${student.firstName} ${student.lastName}: they have ${what}. Use Exit (transfer/alumni) instead.`,
      };
    }
    await prisma.student.delete({ where: { id: student.id } });
    revalidateDirectory();
    return { success: true };
  } catch (error: any) {
    console.error("Error deleting student:", error);
    return { success: false, error: "Failed to delete student." };
  }
}
