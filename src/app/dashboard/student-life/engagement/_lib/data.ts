// Server-only helpers (import from server components only).
import prisma from "@/lib/prisma";

export type ActivityRow = {
  id: string;
  name: string;
  type: "CLUB" | "SPORT" | "SOCIETY";
  patron: string | null;
  members: number;
};

export type ClassRow = { name: string; total: number; active: number; pct: number };

/** Real participation data for one school, from ExtracurricularActivity / ExtracurricularMembership. */
export async function getParticipationData(tenantId: string) {
  const [activities, students] = await Promise.all([
    prisma.extracurricularActivity.findMany({
      where: { tenantId },
      select: {
        id: true,
        name: true,
        activityType: true,
        patron: { select: { firstName: true, lastName: true } },
        _count: { select: { memberships: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.student.findMany({
      where: { tenantId, status: "ACTIVE" },
      select: {
        id: true,
        _count: { select: { extracurricularMemberships: true } },
        enrollments: {
          where: { tenantId },
          orderBy: { academicYear: { startDate: "desc" } },
          take: 1,
          select: { class: { select: { name: true } } },
        },
      },
    }),
  ]);

  const activityRows: ActivityRow[] = activities.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.activityType,
    patron: a.patron ? `${a.patron.firstName} ${a.patron.lastName}` : null,
    members: a._count.memberships,
  }));

  const totalStudents = students.length;
  const participating = students.filter((s) => s._count.extracurricularMemberships > 0).length;

  const byClass = new Map<string, { total: number; active: number }>();
  for (const s of students) {
    const name = s.enrollments[0]?.class.name ?? "Not enrolled";
    const c = byClass.get(name) ?? { total: 0, active: 0 };
    c.total += 1;
    if (s._count.extracurricularMemberships > 0) c.active += 1;
    byClass.set(name, c);
  }
  const classRows: ClassRow[] = Array.from(byClass.entries())
    .map(([name, c]) => ({ name, ...c, pct: c.total ? Math.round((c.active / c.total) * 100) : 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const byType = { CLUB: 0, SPORT: 0, SOCIETY: 0 };
  for (const a of activityRows) byType[a.type] += a.members;

  return {
    activities: activityRows,
    classRows,
    totalStudents,
    participating,
    inactive: totalStudents - participating,
    participationRate: totalStudents ? Math.round((participating / totalStudents) * 100) : 0,
    totalMemberships: activityRows.reduce((acc, a) => acc + a.members, 0),
    byType,
  };
}
