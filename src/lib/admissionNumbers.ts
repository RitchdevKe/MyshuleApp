import prisma from "@/lib/prisma";

/** Next free student admission number for the tenant, e.g. ADM-2026-0243. */
export async function nextAdmissionNumber(tenantId: string, db: Pick<typeof prisma, "student"> = prisma) {
  const year = new Date().getFullYear();
  const count = await db.student.count({ where: { tenantId } });
  for (let n = count + 1; n < count + 1000; n++) {
    const candidate = `ADM-${year}-${String(n).padStart(4, "0")}`;
    const taken = await db.student.findFirst({ where: { tenantId, admissionNumber: candidate }, select: { id: true } });
    if (!taken) return candidate;
  }
  return `ADM-${year}-${Date.now()}`;
}

/**
 * Next free application reference, e.g. APP-2026-0007. The column is unique across all
 * schools, so the check is global rather than per tenant.
 */
export async function nextApplicationNumber(tenantId: string, db: Pick<typeof prisma, "admissionApplication"> = prisma) {
  const year = new Date().getFullYear();
  const count = await db.admissionApplication.count({ where: { tenantId } });
  const tag = tenantId.replace(/-/g, "").slice(0, 4).toUpperCase();
  for (let n = count + 1; n < count + 1000; n++) {
    const candidate = `APP-${year}-${tag}-${String(n).padStart(4, "0")}`;
    const taken = await db.admissionApplication.findFirst({ where: { admissionNumber: candidate }, select: { id: true } });
    if (!taken) return candidate;
  }
  return `APP-${year}-${tag}-${Date.now()}`;
}
