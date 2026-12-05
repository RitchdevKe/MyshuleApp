'use server';

import prisma from '@/lib/prisma';
import { requireTenantId } from "@/lib/tenant";

export async function getStudentsAndSubjects() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  try {
    const students = await prisma.student.findMany({
      where: { tenantId: DEFAULT_TENANT_ID },
      select: { id: true, firstName: true, lastName: true, admissionNumber: true },
      orderBy: { firstName: 'asc' },
    });

    const subjects = await prisma.subject.findMany({
      where: { tenantId: DEFAULT_TENANT_ID },
      select: { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
    });

    return { success: true, students, subjects };
  } catch (error) {
    console.error("Error fetching students and subjects:", error);
    return { success: false, error: "Failed to fetch data" };
  }
}
