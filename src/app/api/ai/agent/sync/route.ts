import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDashboardOverview } from "@/lib/api/modules/dashboard";

export async function GET() {
  try {
    const tenants = await prisma.tenant.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true },
    });

    for (const tenant of tenants) {
      const tenantId = tenant.id;

      const [overview, parentCount, recentIncidents, pendingAdmissions] = await Promise.all([
        getDashboardOverview({ tenantId, userId: "system-sync", level: "ALL" }, {}),
        prisma.user.count({
          where: { tenantUsers: { some: { tenantId, role: { name: "Parent" } } } },
        }),
        prisma.disciplinaryIncident.count({
          where: { tenantId, incidentDate: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        }),
        prisma.admissionApplication.count({
          where: { tenantId, stage: "APPLIED" },
        }),
      ]);

      const stateJson = {
        tenantName: tenant.name,
        activeAcademicYear: overview.activeAcademicYear,
        activeAcademicTerm: overview.activeAcademicTerm,
        stats: {
          activeStudents: overview.counts.activeStudents,
          activeStaff: overview.counts.activeStaff,
          staffOnLeave: overview.counts.staffOnLeave,
          registeredParents: parentCount,
          recentDisciplinaryIncidents: recentIncidents,
          pendingAdmissions,
          recentClinicVisitsLast7Days: overview.recentClinicVisitsLast7Days,
        },
        attendanceToday: overview.attendanceToday,
        finance: overview.finance,
        lastUpdated: new Date().toISOString(),
      };

      await prisma.aiSystemState.upsert({
        where: { tenantId },
        update: { state: stateJson },
        create: {
          tenantId,
          state: stateJson,
        },
      });
    }

    return NextResponse.json({ success: true, message: `Synced ${tenants.length} tenants` });
  } catch (error: any) {
    console.error("AI Sync Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
