import prisma from "@/lib/prisma";

/** Result shape returned by every Health server action (errors are shown to the user). */
export type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export const fail = (error: string) => ({ ok: false as const, error });
export const okData = <T,>(data: T) => ({ ok: true as const, data });
export const text = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
export const errMsg = (e: unknown) => {
  console.error("health action failed:", e);
  return "Could not save. Please try again.";
};

export function parseDate(s: unknown) {
  if (!s) return null;
  const d = new Date(String(s));
  return Number.isNaN(d.getTime()) ? null : d;
}

export const latestEnrollment = {
  enrollments: {
    select: { class: { select: { name: true } } },
    orderBy: { academicYear: { startDate: "desc" as const } },
    take: 1,
  },
};

/** Active students of the signed-in school, for pickers. */
export async function studentOptions(tenantId: string) {
  const students = await prisma.student.findMany({
    where: { tenantId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true, ...latestEnrollment },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return students.map((s) => ({
    id: s.id,
    name: `${s.firstName} ${s.lastName}`,
    admissionNumber: s.admissionNumber,
    grade: s.enrollments[0]?.class?.name ?? "N/A",
  }));
}

/** The student, only if it belongs to the tenant. */
export async function findStudent(tenantId: string, id: string) {
  if (!id) return null;
  return prisma.student.findFirst({
    where: { id, tenantId },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true, ...latestEnrollment },
  });
}
