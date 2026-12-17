"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

type Recommendation = {
  id: string;
  title: string;
  description: string;
  type: string;
  actionLabel: string;
  overloadedRoutes?: { name: string; count: number }[];
};

/** Rule-based suggestions from the signed-in school's own records (no invented figures). */
export async function getRecommendations(): Promise<Recommendation[]> {
  const tenantId = await requireTenantId();
  const recommendations: Recommendation[] = [];

  // 1. Student : staff ratio (active only)
  const [studentCount, staffCount] = await Promise.all([
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.staff.count({ where: { tenantId, status: "ACTIVE" } }),
  ]);
  if (staffCount === 0) {
    recommendations.push({ id: "rec-hiring", title: "No active staff recorded", description: `There are ${studentCount} active students but no active staff records. Add staff in Human Resources.`, type: "HIRING", actionLabel: "Draft job posting" });
  } else {
    const ratio = studentCount / staffCount;
    recommendations.push(
      ratio > 30
        ? { id: "rec-hiring", title: "High Student-to-Staff Ratio", description: `${studentCount} active students and ${staffCount} active staff: ${ratio.toFixed(1)}:1 (target 30:1). Consider hiring.`, type: "HIRING", actionLabel: "Draft job posting" }
        : { id: "rec-hiring-ok", title: "Staffing within target", description: `${studentCount} active students and ${staffCount} active staff: ${ratio.toFixed(1)}:1, within the 30:1 target.`, type: "HIRING", actionLabel: "Draft job posting" }
    );
  }

  // 2. Transport: assigned students vs the route's vehicle capacity (matched by plate)
  const [routes, vehicles] = await Promise.all([
    prisma.transportRoute.findMany({ where: { tenantId }, include: { _count: { select: { assignments: true } } } }),
    prisma.vehicle.findMany({ where: { tenantId }, select: { registrationNumber: true, capacity: true } }),
  ]);
  const capByPlate = new Map(vehicles.map((v) => [v.registrationNumber.replace(/\s+/g, "").toUpperCase(), v.capacity]));
  if (routes.length === 0) {
    recommendations.push({ id: "rec-transport", title: "No transport routes", description: "No transport routes are recorded for this school, so there is nothing to analyse.", type: "TRANSPORT", actionLabel: "" });
  } else {
    const rows = routes.map((r) => {
      const cap = r.vehiclePlate ? capByPlate.get(r.vehiclePlate.replace(/\s+/g, "").toUpperCase()) : undefined;
      return { name: r.routeName, count: r._count.assignments, cap };
    });
    const over = rows.filter((r) => r.cap != null && r.cap > 0 && r.count > r.cap);
    recommendations.push({
      id: "rec-transport",
      title: over.length ? "Transport routes over vehicle capacity" : "Transport routes within capacity",
      description: over.length
        ? `${over.length} route(s) have more assigned students than seats on their vehicle.`
        : `${routes.length} route(s); none has more assigned students than its vehicle's seats.`,
      type: "TRANSPORT",
      actionLabel: "View route breakdown",
      overloadedRoutes: rows.map((r) => ({ name: r.cap != null ? `${r.name} (${r.cap} seats)` : `${r.name} (no vehicle capacity)`, count: r.count })),
    });
  }

  // 3. Discipline in the last 30 days
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const incidentCount = await prisma.disciplinaryIncident.count({ where: { tenantId, incidentDate: { gte: since } } });
  if (incidentCount > 0) {
    recommendations.push({ id: "rec-meeting", title: "Recent Disciplinary Issues", description: `${incidentCount} incident(s) recorded in the last 30 days. Consider a staff or PTA meeting on behaviour.`, type: "MEETING", actionLabel: "Draft meeting invite" });
  }

  return recommendations;
}

export async function generateJobPosting() {
  const tenantId = await requireTenantId();
  const [tenant, staffCount, studentCount] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
    prisma.staff.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
  ]);
  const ratio = staffCount > 0 ? (studentCount / staffCount).toFixed(1) : "n/a";
  return `DRAFT - edit before use (nothing has been posted)

**Job Title**: Subject Teacher
**School Name**: ${tenant?.name ?? ""}

**About the Role**:
We currently have ${studentCount} active students and a student-to-staff ratio of ${ratio}:1, and are expanding our teaching team.

**Requirements**:
- Relevant teaching qualification (TSC registration)
- Passion for student success

**How to Apply**:
[Add the school's application contact here]`;
}

export async function generateMeetingInvite() {
  await requireTenantId();
  return `DRAFT - edit before use (nothing has been sent)

**Subject**: Staff / PTA Meeting on Student Behaviour

**Date**: [choose a date]
**Location**: [choose a venue]

**Agenda**:
1. Review of recent disciplinary incidents and student welfare.
2. Academic progress and intervention strategies.
3. Any other business.`;
}
