'use server';

import prisma from '@/lib/prisma';
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { text, errMsg, ON_LOAN } from "../_lib/server";

type Res = { success: true } | { success: false; error: string };

export async function getLibraryMembers() {
  const tenantId = await requireTenantId();
  return prisma.libraryMember.findMany({
    where: { tenantId },
    include: {
      student: {
        select: {
          firstName: true, lastName: true, admissionNumber: true, status: true,
          enrollments: { select: { class: { select: { name: true } } }, orderBy: { academicYear: { startDate: 'desc' } }, take: 1 },
        },
      },
      circulations: { where: { status: { in: ON_LOAN } }, select: { status: true, dueDate: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getStudentsForLibrary() {
  const tenantId = await requireTenantId();
  // Active students of this school who are not members yet.
  return prisma.student.findMany({
    where: { tenantId, status: 'ACTIVE', libraryMember: null },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
}

export async function addLibraryMember(studentId: string, maxBooks = 3): Promise<Res> {
  try {
    const actor = await getActor();
    const student = await prisma.student.findFirst({
      where: { id: text(studentId, 64), tenantId: actor.tenantId, status: 'ACTIVE' },
      select: { id: true, firstName: true, lastName: true, libraryMember: { select: { id: true } } },
    });
    if (!student) return { success: false, error: 'Select an active student.' };
    if (student.libraryMember) return { success: false, error: `${student.firstName} is already a library member.` };
    const limit = Math.round(Number(maxBooks));
    if (!Number.isFinite(limit) || limit < 1 || limit > 20) return { success: false, error: 'Book limit must be between 1 and 20.' };
    const row = await prisma.libraryMember.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), studentId: student.id, status: 'ACTIVE', maxBooks: limit },
    });
    await audit(actor, 'CREATE', 'LibraryMember', row.id, { student: `${student.firstName} ${student.lastName}`, maxBooks: limit });
    return { success: true };
  } catch (error) {
    return { success: false, error: errMsg(error, 'Could not add the member.') };
  }
}

export async function setLibraryMemberStatus(memberId: string, status: 'ACTIVE' | 'SUSPENDED'): Promise<Res> {
  try {
    if (status !== 'ACTIVE' && status !== 'SUSPENDED') return { success: false, error: 'Unknown status.' };
    const actor = await getActor();
    const res = await prisma.libraryMember.updateMany({
      where: { id: String(memberId), tenantId: actor.tenantId },
      data: { status, ...stampUpdate(actor) },
    });
    if (!res.count) return { success: false, error: 'Member not found.' };
    await audit(actor, 'UPDATE', 'LibraryMember', String(memberId), { status });
    return { success: true };
  } catch (error) {
    return { success: false, error: errMsg(error) };
  }
}

export async function removeLibraryMember(memberId: string): Promise<Res> {
  try {
    const actor = await getActor();
    const member = await prisma.libraryMember.findFirst({ where: { id: String(memberId), tenantId: actor.tenantId }, select: { id: true, studentId: true } });
    if (!member) return { success: false, error: 'Member not found.' };
    const [active, history] = await Promise.all([
      prisma.libraryCirculation.count({ where: { tenantId: actor.tenantId, memberId: member.id, status: { in: ON_LOAN } } }),
      prisma.libraryCirculation.count({ where: { tenantId: actor.tenantId, memberId: member.id } }),
    ]);
    if (active) return { success: false, error: `This member still has ${active} book(s) on loan. Return them first.` };
    if (history) return { success: false, error: 'This member has loan history and cannot be removed. Suspend the membership instead.' };
    await prisma.libraryMember.deleteMany({ where: { id: member.id, tenantId: actor.tenantId } });
    await audit(actor, 'DELETE', 'LibraryMember', member.id, { studentId: member.studentId });
    return { success: true };
  } catch (error) {
    return { success: false, error: errMsg(error, 'Could not remove the member.') };
  }
}
