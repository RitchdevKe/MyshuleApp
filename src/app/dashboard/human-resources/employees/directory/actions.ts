"use server";

import prisma from "@/lib/prisma";
import { getActor, audit } from "@/lib/ownership";
import type { Department, StaffStatus, Prisma } from "@prisma/client";

const DEPARTMENTS: Department[] = ["ACADEMICS", "ADMINISTRATION", "TRANSPORT", "KITCHEN", "SUPPORT"];
const STATUSES: StaffStatus[] = ["ACTIVE", "ON_LEAVE", "RESIGNED", "TERMINATED"];

const staffInclude = {
  user: { select: { email: true, phoneNumber: true } },
  salaryStructure: { select: { id: true, name: true, grade: true } },
  streams: { select: { id: true, name: true, class: { select: { name: true } } } },
  _count: {
    select: {
      allocations: true,
      timetableSlots: true,
      payslips: true,
      leaveRequests: true,
      appraisals: true,
      certifications: true,
    },
  },
} satisfies Prisma.StaffInclude;

async function loadOne(tenantId: string, id: string) {
  return prisma.staff.findFirst({ where: { id, tenantId }, include: staffInclude });
}

/** All staff of the signed-in school, with their login account and Academics links. */
export async function getStaff() {
  const actor = await getActor();
  try {
    const [staff, structures] = await Promise.all([
      prisma.staff.findMany({
        where: { tenantId: actor.tenantId },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
        include: staffInclude,
      }),
      prisma.salaryStructure.findMany({
        where: { tenantId: actor.tenantId },
        orderBy: { name: "asc" },
        select: { id: true, name: true, grade: true },
      }),
    ]);
    return { staff, structures };
  } catch (error) {
    console.error("Error fetching staff:", error);
    return { staff: [], structures: [] };
  }
}

export type StaffInput = {
  firstName: string;
  lastName: string;
  jobTitle: string;
  department: string;
  employeeNumber: string;
  email: string;
  phone: string;
  status?: string;
  gender?: string;
  hireDate?: string;
  endDate?: string;
  salaryStructureId?: string;
  /** Monthly basic pay in KES; blank = use the salary structure minimum. */
  basicSalary?: string | number | null;
};

type FieldErrors = Partial<Record<keyof StaffInput, string>>;

function parseDate(v?: string) {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? undefined : d;
}

/** Shared validation for create/edit. Returns cleaned values or field errors. */
async function validate(tenantId: string, input: StaffInput, editingId?: string) {
  const errors: FieldErrors = {};
  const firstName = (input.firstName || "").trim();
  const lastName = (input.lastName || "").trim();
  const jobTitle = (input.jobTitle || "").trim();
  const employeeNumber = (input.employeeNumber || "").trim().toUpperCase();
  const email = (input.email || "").trim().toLowerCase();
  const phone = (input.phone || "").trim();
  // Stored as MALE / FEMALE like the rest of the staff data.
  const gender = (input.gender || "").trim().toUpperCase();
  if (gender && gender !== "MALE" && gender !== "FEMALE") errors.gender = "Choose Male or Female.";

  if (!firstName) errors.firstName = "First name is required.";
  if (!lastName) errors.lastName = "Last name is required.";
  if (!jobTitle) errors.jobTitle = "Job title is required.";
  if (!employeeNumber) errors.employeeNumber = "Staff number is required.";
  if (!DEPARTMENTS.includes(input.department as Department)) errors.department = "Choose a department.";
  const status = (input.status || "ACTIVE") as StaffStatus;
  if (!STATUSES.includes(status)) errors.status = "Choose a valid status.";
  if (!editingId) {
    if (!email) errors.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address.";
    if (phone && !/^\+?[0-9 ]{9,15}$/.test(phone)) errors.phone = "Enter a valid phone number (digits only, e.g. 0712345678).";
  }

  const hireDate = parseDate(input.hireDate);
  const endDate = parseDate(input.endDate);
  if (hireDate === undefined) errors.hireDate = "Invalid hire date.";
  if (endDate === undefined) errors.endDate = "Invalid end date.";
  if (hireDate && endDate && endDate < hireDate) errors.endDate = "End date cannot be before the hire date.";

  const rawSalary = input.basicSalary == null ? "" : String(input.basicSalary).replace(/,/g, "").trim();
  let basicSalary: number | null = null;
  if (rawSalary) {
    const n = Number(rawSalary);
    if (!Number.isFinite(n) || n <= 0) errors.basicSalary = "Enter a monthly basic salary greater than 0, or leave it blank.";
    else basicSalary = Math.round(n * 100) / 100;
  }

  let salaryStructureId: string | null = input.salaryStructureId || null;
  if (salaryStructureId) {
    const ss = await prisma.salaryStructure.findFirst({ where: { id: salaryStructureId, tenantId }, select: { id: true, name: true, baseRangeMin: true, baseRangeMax: true } });
    if (!ss) errors.salaryStructureId = "Salary structure not found in this school.";
    else if (basicSalary != null && (basicSalary < ss.baseRangeMin || basicSalary > ss.baseRangeMax)) {
      const f = (v: number) => v.toLocaleString("en-KE");
      errors.basicSalary = `Must be within the ${ss.name} scale: KES ${f(ss.baseRangeMin)} to ${f(ss.baseRangeMax)}.`;
    }
  } else salaryStructureId = null;

  if (employeeNumber) {
    const dup = await prisma.staff.findFirst({
      where: { tenantId, employeeNumber: { equals: employeeNumber, mode: "insensitive" }, ...(editingId ? { NOT: { id: editingId } } : {}) },
      select: { firstName: true, lastName: true },
    });
    if (dup) errors.employeeNumber = `Staff number ${employeeNumber} is already used by ${dup.firstName} ${dup.lastName}.`;
  }

  let existingUser: { id: string; phoneNumber: string | null } | null = null;
  if (!editingId && email && !errors.email) {
    existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true, phoneNumber: true } });
    if (existingUser) {
      const taken = await prisma.staff.findFirst({
        where: { tenantId, userId: existingUser.id },
        select: { firstName: true, lastName: true },
      });
      if (taken) errors.email = `This email already belongs to staff member ${taken.firstName} ${taken.lastName}.`;
    }
    if (phone && !errors.phone) {
      const phoneOwner = await prisma.user.findFirst({ where: { phoneNumber: phone }, select: { id: true } });
      if (phoneOwner && phoneOwner.id !== existingUser?.id) errors.phone = "This phone number is already used by another account.";
    }
  }

  return {
    errors,
    values: {
      firstName, lastName, jobTitle, employeeNumber, email, phone, status,
      gender: gender || null,
      department: input.department as Department,
      hireDate: hireDate || null,
      endDate: endDate || null,
      salaryStructureId,
      basicSalary,
    },
    existingUser,
  };
}

function prismaMessage(error: unknown) {
  const e = error as { code?: string; meta?: { target?: string[] }; message?: string };
  if (e?.code === "P2002") return "A record with these details already exists (duplicate staff number, email or phone).";
  return e?.message || "Something went wrong.";
}

export async function createStaff(input: StaffInput) {
  const actor = await getActor();
  try {
    const { errors, values, existingUser } = await validate(actor.tenantId, input);
    if (Object.keys(errors).length) return { success: false as const, error: "Please fix the highlighted fields.", fieldErrors: errors };

    const linkedExisting = !!existingUser;
    const staff = await prisma.$transaction(async (tx) => {
      const userId =
        existingUser?.id ??
        (
          await tx.user.create({
            // No password yet: login access is granted from Administration > Users.
            data: { email: values.email, phoneNumber: values.phone || undefined, passwordHash: "TEMPORARY_HASH" },
            select: { id: true },
          })
        ).id;
      return tx.staff.create({
        data: {
          tenantId: actor.tenantId,
          userId,
          firstName: values.firstName,
          lastName: values.lastName,
          jobTitle: values.jobTitle,
          department: values.department,
          employeeNumber: values.employeeNumber,
          gender: values.gender,
          hireDate: values.hireDate ?? new Date(),
          endDate: values.endDate,
          salaryStructureId: values.salaryStructureId,
          basicSalary: values.basicSalary,
          status: "ACTIVE",
          // Staff has createdById/updatedById but no ownership `department` column (department is the staff member's own).
          createdById: actor.userId,
          updatedById: actor.userId,
        },
        select: { id: true },
      });
    }, { maxWait: 15000, timeout: 30000 });

    await audit(actor, "CREATE", "Staff", staff.id, {
      name: `${values.firstName} ${values.lastName}`,
      employeeNumber: values.employeeNumber,
      linkedExistingUser: linkedExisting,
    });
    const row = await loadOne(actor.tenantId, staff.id);
    return {
      success: true as const,
      data: row,
      message: linkedExisting
        ? `${values.firstName} ${values.lastName} added and linked to the existing login account ${values.email}.`
        : `${values.firstName} ${values.lastName} added. Grant login access in Administration > Users.`,
    };
  } catch (error) {
    console.error("Error creating staff:", error);
    return { success: false as const, error: prismaMessage(error) };
  }
}

export async function updateStaff(id: string, input: StaffInput) {
  const actor = await getActor();
  try {
    const current = await prisma.staff.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!current) return { success: false as const, error: "Staff member not found in this school." };

    const { errors, values } = await validate(actor.tenantId, input, id);
    if (Object.keys(errors).length) return { success: false as const, error: "Please fix the highlighted fields.", fieldErrors: errors };

    const leaving = values.status === "TERMINATED" || values.status === "RESIGNED";
    // The form sends the current end date; leaving staff get today's date when none is given.
    const endDate = values.endDate ?? (leaving ? current.endDate ?? new Date() : null);

    const data = {
      firstName: values.firstName,
      lastName: values.lastName,
      jobTitle: values.jobTitle,
      department: values.department,
      employeeNumber: values.employeeNumber,
      status: values.status,
      gender: values.gender,
      hireDate: values.hireDate ?? current.hireDate,
      endDate,
      salaryStructureId: values.salaryStructureId,
      basicSalary: values.basicSalary,
      updatedById: actor.userId,
    };
    const res = await prisma.staff.updateMany({ where: { id, tenantId: actor.tenantId }, data });
    if (res.count === 0) return { success: false as const, error: "Staff member not found in this school." };

    const changed = (Object.keys(data) as (keyof typeof data)[]).filter((k) => {
      if (k === "updatedById") return false;
      const before = current[k as keyof typeof current];
      const after = data[k];
      return String(before instanceof Date ? before.toISOString() : before ?? "") !== String(after instanceof Date ? after.toISOString() : after ?? "");
    });
    await audit(actor, "UPDATE", "Staff", id, { changed, status: values.status });
    const row = await loadOne(actor.tenantId, id);
    return { success: true as const, data: row, message: `${values.firstName} ${values.lastName} updated.` };
  } catch (error) {
    console.error("Error updating staff:", error);
    return { success: false as const, error: prismaMessage(error) };
  }
}

/**
 * Deletes a staff member only when nothing else points at them. Anyone with payroll, teaching,
 * timetable, leave, appraisal or attendance history is deactivated (TERMINATED + end date) instead,
 * so payslips and academic records keep their owner.
 */
export async function deleteStaff(id: string) {
  const actor = await getActor();
  try {
    const staff = await prisma.staff.findFirst({
      where: { id, tenantId: actor.tenantId },
      include: {
        _count: {
          select: {
            payslips: true, allocations: true, streams: true, timetableSlots: true, leaveRequests: true,
            leaveBalances: true, appraisals: true, conductedAppraisals: true, attendanceRegisters: true,
            lessonPlans: true, assignments: true, teachingRecords: true, disciplinaryIncidents: true,
            disciplinaryActions: true, timesheets: true, certifications: true, trainingRequests: true,
            goals: true, interviews: true, grievances: true, extracurriculars: true, transportRoutes: true,
            vehicles: true, trips: true, stores: true, trainingPrograms: true, sentFeedback: true, receivedFeedback: true,
          },
        },
      },
    });
    if (!staff) return { success: false as const, error: "Staff member not found in this school." };
    const name = `${staff.firstName} ${staff.lastName}`;

    const links = Object.entries(staff._count).filter(([, n]) => n > 0);
    if (links.length) {
      const describe = links.map(([k, n]) => `${n} ${k.replace(/([A-Z])/g, " $1").toLowerCase()}`).join(", ");
      await prisma.staff.updateMany({
        where: { id, tenantId: actor.tenantId },
        // Employment ends today unless it already ended earlier.
        data: { status: "TERMINATED", endDate: staff.endDate && staff.endDate < new Date() ? staff.endDate : new Date(), updatedById: actor.userId },
      });
      await audit(actor, "ARCHIVE", "Staff", id, { name, reason: "has linked records", links: Object.fromEntries(links) });
      const row = await loadOne(actor.tenantId, id);
      return {
        success: true as const,
        deactivated: true as const,
        data: row,
        message: `${name} has linked records (${describe}), so they were marked TERMINATED instead of deleted. Their history is kept.`,
      };
    }

    await prisma.staff.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Staff", id, { name, employeeNumber: staff.employeeNumber });
    return { success: true as const, deactivated: false as const, message: `${name} deleted.` };
  } catch (error) {
    console.error("Error deleting staff:", error);
    return { success: false as const, error: prismaMessage(error) };
  }
}
