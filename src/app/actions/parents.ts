'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { requireTenantId } from "@/lib/tenant";
import { findOrCreateParentUser } from "@/lib/parentAccounts";

const PARENT_PATHS = ['/dashboard/registration/parents/parents', '/dashboard/registration/parents/guardians'];
const revalidateParents = () => PARENT_PATHS.forEach(p => revalidatePath(p));

// Never send password hashes or other account internals to the browser.
const SAFE_USER = { select: { id: true, email: true, status: true, createdAt: true } } as const;

export async function getParents() {
  try {
    const tenantId = await requireTenantId();
    const parents = await prisma.parent.findMany({
      where: { tenantId },
      include: {
        user: SAFE_USER,
        students: {
          where: { tenantId },
          include: {
            student: {
              select: {
                id: true, firstName: true, lastName: true, admissionNumber: true,
                enrollments: { select: { class: { select: { name: true } } }, orderBy: { academicYear: { startDate: 'desc' } }, take: 1 },
              },
            },
          },
        },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    // Phone-only parents get a non-routable placeholder login email; hide it.
    const data = parents.map(p => ({
      ...p,
      user: p.user ? { ...p.user, email: p.user.email.endsWith('@no-email.myshule.local') ? '' : p.user.email } : p.user,
    }));
    return { success: true, data };
  } catch (error: any) {
    console.error("getParents error:", error);
    return { success: false, error: "Failed to load parents.", data: [] as any[] };
  }
}

type ParentInput = {
  firstName: string;
  lastName: string;
  email: string;
  phonePrimary: string;
  nationalIdNumber?: string;
  status: string; // 'Active' or 'Archived'
};

function cleanParent(data: ParentInput) {
  const firstName = String(data.firstName || "").trim();
  const lastName = String(data.lastName || "").trim();
  const email = String(data.email || "").trim().toLowerCase();
  const phonePrimary = String(data.phonePrimary || "").trim();
  if (!firstName || !lastName) return { error: "Enter the parent's first and last name." };
  if (!/^\+?[\d\s-]{7,20}$/.test(phonePrimary)) return { error: "Enter a valid phone number." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (!["Active", "Archived"].includes(data.status)) return { error: "Select a status." };
  return {
    data: {
      firstName, lastName, email, phonePrimary,
      nationalIdNumber: String(data.nationalIdNumber || "").trim() || null,
      userStatus: data.status === "Active" ? "ACTIVE" as const : "SUSPENDED" as const,
    },
  };
}

// True when the login is used only by this school's parent profile.
async function accountIsPrivate(userId: string, tenantId: string) {
  const [otherParents, tenantUsers, staff, students] = await Promise.all([
    prisma.parent.count({ where: { userId, tenantId: { not: tenantId } } }),
    prisma.tenantUser.count({ where: { userId } }),
    prisma.staff.count({ where: { userId } }),
    prisma.student.count({ where: { userId } }),
  ]);
  return otherParents + tenantUsers + staff + students === 0;
}

export async function addParent(data: ParentInput) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanParent(data);
    if ("error" in v) return { success: false, error: v.error };
    const d = v.data!;
    const dupe = await prisma.parent.findFirst({ where: { tenantId, phonePrimary: d.phonePrimary }, select: { firstName: true, lastName: true } });
    if (dupe) return { success: false, error: `${dupe.firstName} ${dupe.lastName} already uses that phone number.` };

    const user = await findOrCreateParentUser(prisma, { email: d.email || null, phone: d.phonePrimary });
    const existing = await prisma.parent.findFirst({ where: { tenantId, userId: user.id }, select: { id: true } });
    if (existing) return { success: false, error: "That email or phone already belongs to a parent in this school." };

    const parent = await prisma.parent.create({
      data: { tenantId, userId: user.id, firstName: d.firstName, lastName: d.lastName, phonePrimary: d.phonePrimary, nationalIdNumber: d.nationalIdNumber },
    });
    if (await accountIsPrivate(user.id, tenantId)) {
      await prisma.user.update({ where: { id: user.id }, data: { status: d.userStatus } });
    }
    revalidateParents();
    return { success: true, data: { id: parent.id } };
  } catch (error: any) {
    console.error("addParent error:", error);
    if (error?.code === 'P2002') return { success: false, error: "That email or phone is already used by another account." };
    return { success: false, error: "Failed to add the parent." };
  }
}

export async function updateParent(id: string, data: ParentInput) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanParent(data);
    if ("error" in v) return { success: false, error: v.error };
    const d = v.data!;
    const parent = await prisma.parent.findFirst({ where: { id, tenantId }, include: { user: SAFE_USER } });
    if (!parent) return { success: false, error: "Parent not found." };
    const dupe = await prisma.parent.findFirst({ where: { tenantId, phonePrimary: d.phonePrimary, id: { not: id } }, select: { firstName: true, lastName: true } });
    if (dupe) return { success: false, error: `${dupe.firstName} ${dupe.lastName} already uses that phone number.` };

    // Login details (email, phone, status) are shared across schools; only change them
    // when this school is the account's only user.
    const currentEmail = parent.user.email.endsWith('@no-email.myshule.local') ? '' : parent.user.email;
    const loginChanged = d.email !== currentEmail || d.userStatus !== parent.user.status;
    if (loginChanged) {
      if (!(await accountIsPrivate(parent.userId, tenantId))) {
        return { success: false, error: "This parent's login is shared with another school or role, so its email and status can't be changed here." };
      }
      await prisma.user.update({
        where: { id: parent.userId },
        data: { ...(d.email && d.email !== currentEmail ? { email: d.email } : {}), status: d.userStatus },
      });
    }
    await prisma.parent.update({
      where: { id },
      data: { firstName: d.firstName, lastName: d.lastName, phonePrimary: d.phonePrimary, nationalIdNumber: d.nationalIdNumber },
    });
    revalidateParents();
    return { success: true };
  } catch (error: any) {
    console.error("updateParent error:", error);
    if (error?.code === 'P2002') return { success: false, error: "That email is already used by another account." };
    return { success: false, error: "Failed to update the parent." };
  }
}

export async function deleteParent(id: string) {
  try {
    const tenantId = await requireTenantId();
    const parent = await prisma.parent.findFirst({
      where: { id, tenantId },
      select: { id: true, userId: true, firstName: true, lastName: true, _count: { select: { students: true } } },
    });
    if (!parent) return { success: false, error: "Parent not found." };
    if (parent._count.students > 0) {
      return {
        success: false,
        error: `${parent.firstName} ${parent.lastName} is linked to ${parent._count.students} student(s). Archive them instead, or re-assign the students first.`,
      };
    }
    await prisma.parent.delete({ where: { id: parent.id } });
    // Remove the login too, but only if nothing else (another school, staff, student) uses it.
    if (await accountIsPrivate(parent.userId, tenantId)) {
      const stillParent = await prisma.parent.count({ where: { userId: parent.userId } });
      if (stillParent === 0) await prisma.user.delete({ where: { id: parent.userId } }).catch(() => {});
    }
    revalidateParents();
    return { success: true };
  } catch (error: any) {
    console.error("deleteParent error:", error);
    return { success: false, error: "Failed to delete the parent." };
  }
}

export async function getParentLayoutStats() {
  try {
    const tenantId = await requireTenantId();
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const [totalParents, activeGuardians, messagesCount, overdueInvoices] = await Promise.all([
      prisma.parent.count({ where: { tenantId } }),
      prisma.studentParent.count({ where: { tenantId, canPickupFromSchool: true } }),
      prisma.communicationLog.count({ where: { tenantId, sentAt: { gte: startOfMonth } } }),
      prisma.invoice.count({ where: { tenantId, status: { in: ["UNPAID", "PARTIALLY_PAID"] }, dueDate: { lt: new Date() } } }),
    ]);
    return { totalParents, activeGuardians, messagesCount, overdueInvoices };
  } catch (error) {
    console.error("getParentLayoutStats error:", error);
    return { totalParents: 0, activeGuardians: 0, messagesCount: 0, overdueInvoices: 0 };
  }
}
