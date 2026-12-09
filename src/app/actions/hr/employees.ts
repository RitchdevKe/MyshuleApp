"use server";

import prisma from "@/lib/prisma";
import { getActor, audit } from "@/lib/ownership";

const DAY = 86400000;

/** Header numbers for HR > Employees, all for the signed-in school. */
export async function getEmployeeLayoutStats() {
  const actor = await getActor();
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const in60 = new Date(now.getTime() + 60 * DAY);
    const [totalEmployees, newHires, contractRenewals, openPositions] = await Promise.all([
      prisma.staff.count({ where: { tenantId: actor.tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } } }),
      prisma.staff.count({ where: { tenantId: actor.tenantId, hireDate: { gte: monthStart } } }),
      prisma.staff.count({ where: { tenantId: actor.tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] }, endDate: { not: null, lte: in60 } } }),
      prisma.jobOpening.count({ where: { tenantId: actor.tenantId, status: { in: ["Active", "Open", "ACTIVE", "OPEN"] } } }),
    ]);
    return { totalEmployees, newHires, contractRenewals, openPositions };
  } catch (error) {
    console.error("getEmployeeLayoutStats failed:", error);
    return { totalEmployees: 0, newHires: 0, contractRenewals: 0, openPositions: 0 };
  }
}

/**
 * Employment terms per staff member. There is no contract table yet, so a "contract" is the
 * staff record's hire date (start) and end date (empty = permanent).
 */
export async function getContracts() {
  const actor = await getActor();
  const staff = await prisma.staff.findMany({
    where: { tenantId: actor.tenantId },
    orderBy: [{ endDate: { sort: "asc", nulls: "last" } }, { firstName: "asc" }],
    select: {
      id: true, firstName: true, lastName: true, jobTitle: true, department: true,
      employeeNumber: true, hireDate: true, endDate: true, status: true, updatedById: true,
    },
  });
  return JSON.parse(JSON.stringify(staff)) as {
    id: string; firstName: string; lastName: string; jobTitle: string; department: string;
    employeeNumber: string; hireDate: string; endDate: string | null; status: string; updatedById: string | null;
  }[];
}

export async function updateContractTerms(staffId: string, input: { startDate: string; endDate: string }) {
  const actor = await getActor();
  try {
    const current = await prisma.staff.findFirst({ where: { id: staffId, tenantId: actor.tenantId } });
    if (!current) return { success: false as const, error: "Staff member not found in this school." };
    const start = new Date(input.startDate);
    if (!input.startDate || isNaN(start.getTime())) return { success: false as const, error: "Start date is required." };
    let end: Date | null = null;
    if (input.endDate) {
      end = new Date(input.endDate);
      if (isNaN(end.getTime())) return { success: false as const, error: "End date is invalid." };
      if (end < start) return { success: false as const, error: "End date cannot be before the start date." };
    }
    await prisma.staff.updateMany({
      where: { id: staffId, tenantId: actor.tenantId },
      data: { hireDate: start, endDate: end, updatedById: actor.userId },
    });
    await audit(actor, "UPDATE", "Staff", staffId, {
      contract: true,
      from: { start: current.hireDate, end: current.endDate },
      to: { start, end },
    });
    return { success: true as const, message: `Contract terms for ${current.firstName} ${current.lastName} saved.`, data: { hireDate: start.toISOString(), endDate: end?.toISOString() ?? null } };
  } catch (error) {
    console.error("updateContractTerms failed:", error);
    return { success: false as const, error: (error as Error).message || "Could not save contract." };
  }
}

/** Extends a fixed-term contract by N months from its end date (or today if already expired). */
export async function renewContract(staffId: string, months: number) {
  const actor = await getActor();
  try {
    if (![3, 6, 12, 24, 36].includes(months)) return { success: false as const, error: "Choose a renewal period." };
    const current = await prisma.staff.findFirst({ where: { id: staffId, tenantId: actor.tenantId } });
    if (!current) return { success: false as const, error: "Staff member not found in this school." };
    if (current.status === "TERMINATED" || current.status === "RESIGNED") {
      return { success: false as const, error: `${current.firstName} ${current.lastName} has left (${current.status}); reactivate them in the Directory first.` };
    }
    const base = current.endDate && current.endDate > new Date() ? current.endDate : new Date();
    const end = new Date(base);
    end.setMonth(end.getMonth() + months);
    await prisma.staff.updateMany({ where: { id: staffId, tenantId: actor.tenantId }, data: { endDate: end, updatedById: actor.userId } });
    await audit(actor, "UPDATE", "Staff", staffId, { contract: "RENEW", months, from: current.endDate, to: end });
    return { success: true as const, message: `Contract renewed to ${end.toLocaleDateString("en-GB")}.`, data: { endDate: end.toISOString() } };
  } catch (error) {
    console.error("renewContract failed:", error);
    return { success: false as const, error: (error as Error).message || "Could not renew contract." };
  }
}

/** Staff documents on record. Only certifications have a table today (see Training > Certifications). */
export async function getStaffDocuments() {
  const actor = await getActor();
  const certs = await prisma.certification.findMany({
    where: { tenantId: actor.tenantId },
    orderBy: { issueDate: "desc" },
    select: {
      id: true, name: true, issuer: true, issueDate: true, expiryDate: true, status: true,
      staff: { select: { id: true, firstName: true, lastName: true, employeeNumber: true } },
    },
  });
  return JSON.parse(JSON.stringify(certs)) as {
    id: string; name: string; issuer: string; issueDate: string; expiryDate: string | null; status: string;
    staff: { id: string; firstName: string; lastName: string; employeeNumber: string };
  }[];
}

/** Staff grouped for the org chart (signed-in school only). */
export async function getOrgChartStaff() {
  const actor = await getActor();
  return prisma.staff.findMany({
    where: { tenantId: actor.tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
    orderBy: [{ department: "asc" }, { jobTitle: "asc" }, { firstName: "asc" }],
    select: { id: true, firstName: true, lastName: true, jobTitle: true, department: true },
  });
}
