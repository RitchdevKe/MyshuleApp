'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { requireTenantId } from '@/lib/tenant';
import { findOrCreateParent } from '@/lib/parentAccounts';

// A "guardian" is a link between a student and a parent/guardian profile (StudentParent),
// with the permissions the school holds for that person: pickup, emergency contact, fees.

const RELATIONSHIPS = ['FATHER', 'MOTHER', 'GUARDIAN', 'SPONSOR', 'OTHER'] as const;
type Relationship = (typeof RELATIONSHIPS)[number];

// The guardians page loads its data on the client; only the server-rendered parents list needs revalidating.
const revalidate = () => revalidatePath('/dashboard/registration/parents/parents');

export async function getGuardianLinks() {
  try {
    const tenantId = await requireTenantId();
    const links = await prisma.studentParent.findMany({
      where: { tenantId },
      include: {
        parent: { select: { id: true, firstName: true, lastName: true, phonePrimary: true, nationalIdNumber: true } },
        student: {
          select: {
            id: true, firstName: true, lastName: true, admissionNumber: true, status: true,
            enrollments: { select: { class: { select: { name: true } } }, orderBy: { academicYear: { startDate: 'desc' } }, take: 1 },
          },
        },
      },
      orderBy: [{ parent: { firstName: 'asc' } }, { parent: { lastName: 'asc' } }],
    });
    return {
      success: true,
      data: links.map(l => ({
        id: l.id,
        parentId: l.parent.id,
        name: `${l.parent.firstName} ${l.parent.lastName}`.trim(),
        phone: l.parent.phonePrimary,
        nationalIdNumber: l.parent.nationalIdNumber || '',
        relationship: l.relationship,
        canPickupFromSchool: l.canPickupFromSchool,
        isEmergencyContact: l.isEmergencyContact,
        isFinancialSponsor: l.isFinancialSponsor,
        studentId: l.student.id,
        studentName: `${l.student.firstName} ${l.student.lastName}`.trim(),
        admissionNumber: l.student.admissionNumber,
        className: l.student.enrollments[0]?.class?.name || '',
      })),
    };
  } catch (error) {
    console.error('getGuardianLinks error:', error);
    return { success: false, error: 'Failed to load guardians.', data: [] as any[] };
  }
}

export async function getGuardianFormOptions() {
  try {
    const tenantId = await requireTenantId();
    const [students, parents] = await Promise.all([
      prisma.student.findMany({
        where: { tenantId, status: 'ACTIVE' },
        select: { id: true, firstName: true, lastName: true, admissionNumber: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      prisma.parent.findMany({
        where: { tenantId },
        select: { id: true, firstName: true, lastName: true, phonePrimary: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
    ]);
    return {
      success: true,
      students: students.map(s => ({ id: s.id, label: `${s.firstName} ${s.lastName} (${s.admissionNumber})` })),
      parents: parents.map(p => ({ id: p.id, label: `${p.firstName} ${p.lastName} · ${p.phonePrimary}` })),
    };
  } catch (error) {
    console.error('getGuardianFormOptions error:', error);
    return { success: false, error: 'Failed to load students and parents.', students: [], parents: [] };
  }
}

type LinkFlags = {
  relationship: string;
  canPickupFromSchool: boolean;
  isEmergencyContact: boolean;
  isFinancialSponsor: boolean;
  nationalIdNumber?: string;
};

function cleanFlags(d: LinkFlags) {
  if (!RELATIONSHIPS.includes(d.relationship as Relationship)) return { error: 'Select the relationship to the student.' };
  return {
    data: {
      relationship: d.relationship as Relationship,
      canPickupFromSchool: !!d.canPickupFromSchool,
      isEmergencyContact: !!d.isEmergencyContact,
      isFinancialSponsor: !!d.isFinancialSponsor,
    },
    nationalIdNumber: String(d.nationalIdNumber || '').trim(),
  };
}

export async function addGuardianLink(input: LinkFlags & {
  studentId: string;
  parentId?: string;
  newGuardian?: { name: string; phone: string; email?: string };
}) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanFlags(input);
    if ('error' in v) return { success: false, error: v.error };
    const student = await prisma.student.findFirst({ where: { id: input.studentId, tenantId }, select: { id: true } });
    if (!student) return { success: false, error: 'Select a student.' };

    let parentId = input.parentId || '';
    if (parentId) {
      const p = await prisma.parent.findFirst({ where: { id: parentId, tenantId }, select: { id: true } });
      if (!p) return { success: false, error: 'Select a guardian.' };
    } else {
      const name = String(input.newGuardian?.name || '').trim();
      const phone = String(input.newGuardian?.phone || '').trim();
      const email = String(input.newGuardian?.email || '').trim().toLowerCase();
      if (name.split(/\s+/).length < 2) return { success: false, error: "Enter the guardian's first and last name." };
      if (!/^\+?[\d\s-]{7,20}$/.test(phone)) return { success: false, error: 'Enter a valid phone number.' };
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { success: false, error: 'Enter a valid email address.' };
      const parent = await findOrCreateParent(prisma, tenantId, { name, phone, email: email || null });
      parentId = parent.id;
    }

    const existing = await prisma.studentParent.findUnique({ where: { studentId_parentId: { studentId: student.id, parentId } }, select: { id: true } });
    if (existing) return { success: false, error: 'That guardian is already linked to this student. Edit the existing entry instead.' };

    await prisma.studentParent.create({ data: { tenantId, studentId: student.id, parentId, ...v.data } });
    if (v.nationalIdNumber) await prisma.parent.update({ where: { id: parentId }, data: { nationalIdNumber: v.nationalIdNumber } });
    revalidate();
    return { success: true };
  } catch (error: any) {
    console.error('addGuardianLink error:', error);
    if (error?.code === 'P2002') return { success: false, error: 'That email or phone is already used by another account.' };
    return { success: false, error: 'Failed to add the guardian.' };
  }
}

export async function updateGuardianLink(id: string, input: LinkFlags) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanFlags(input);
    if ('error' in v) return { success: false, error: v.error };
    const link = await prisma.studentParent.findFirst({ where: { id, tenantId }, select: { id: true, parentId: true } });
    if (!link) return { success: false, error: 'Guardian link not found.' };
    await prisma.studentParent.update({ where: { id }, data: v.data });
    await prisma.parent.update({ where: { id: link.parentId }, data: { nationalIdNumber: v.nationalIdNumber || null } });
    revalidate();
    return { success: true };
  } catch (error) {
    console.error('updateGuardianLink error:', error);
    return { success: false, error: 'Failed to update the guardian.' };
  }
}

/** Unlinks the guardian from the student. The parent profile and login stay. */
export async function removeGuardianLink(id: string) {
  try {
    const tenantId = await requireTenantId();
    const link = await prisma.studentParent.findFirst({
      where: { id, tenantId },
      select: { id: true, studentId: true, student: { select: { firstName: true, lastName: true } } },
    });
    if (!link) return { success: false, error: 'Guardian link not found.' };
    const others = await prisma.studentParent.count({ where: { tenantId, studentId: link.studentId, id: { not: id } } });
    if (others === 0) {
      return { success: false, error: `This is ${link.student.firstName} ${link.student.lastName}'s only parent or guardian. Add another one before removing it.` };
    }
    await prisma.studentParent.delete({ where: { id } });
    revalidate();
    return { success: true };
  } catch (error) {
    console.error('removeGuardianLink error:', error);
    return { success: false, error: 'Failed to remove the guardian.' };
  }
}
