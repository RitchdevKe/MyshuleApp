"use server";

import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";

/** Header stats for Student Life > Leadership, scoped to the signed-in school. */
export async function getLeadershipLayoutStats() {
  const empty = { activeLeaders: 0, openPositions: 0, openElections: 0, candidates: 0 };
  try {
    const session = await getSession();
    if (!session?.tenantId) return empty;
    const tenantId = session.tenantId;
    const [leaders, openPositions, openElections, candidates] = await Promise.all([
      prisma.leadershipPosition.findMany({
        where: { tenantId, status: "Active", studentId: { not: null } },
        select: { studentId: true },
        distinct: ["studentId"],
      }),
      prisma.leadershipPosition.count({ where: { tenantId, status: "Vacant" } }),
      prisma.election.count({ where: { tenantId, status: { in: ["Upcoming", "Live"] } } }),
      prisma.electionCandidate.count({ where: { election: { tenantId, status: { in: ["Upcoming", "Live"] } } } }),
    ]);
    return { activeLeaders: leaders.length, openPositions, openElections, candidates };
  } catch (error) {
    console.error("getLeadershipLayoutStats failed", error);
    return empty;
  }
}
