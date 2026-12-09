"use server";

import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";

/** Header figures for Human Resources > Performance, scoped to the signed-in school. */
export async function getPerformanceLayoutStats() {
  const { tenantId } = await getActor();
  const now = new Date();
  const quarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
  try {
    const [drafts, submitted, totalGoals, completedGoals, feedbackThisQuarter] = await Promise.all([
      prisma.appraisal.count({ where: { tenantId, status: "Draft" } }),
      prisma.appraisal.count({ where: { tenantId, status: "Submitted" } }),
      prisma.goal.count({ where: { tenantId } }),
      prisma.goal.count({ where: { tenantId, status: "Completed" } }),
      prisma.feedback.count({ where: { tenantId, createdAt: { gte: quarterStart } } }),
    ]);
    return {
      activeAppraisals: drafts + submitted,
      goalsMetPct: totalGoals ? Math.round((completedGoals / totalGoals) * 100) : 0,
      completedGoals,
      totalGoals,
      feedbackThisQuarter,
      needsReview: submitted,
    };
  } catch (error) {
    console.error("performance: layout stats failed", error);
    return { activeAppraisals: 0, goalsMetPct: 0, completedGoals: 0, totalGoals: 0, feedbackThisQuarter: 0, needsReview: 0 };
  }
}
