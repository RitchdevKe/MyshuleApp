"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";

export async function getAcademicSettings() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  let settings = await prisma.academicSettings.findUnique({
    where: { tenantId: DEFAULT_TENANT_ID }
  });

  if (!settings) {
    settings = await prisma.academicSettings.create({
      data: { tenantId: DEFAULT_TENANT_ID }
    });
  }

  return settings;
}

export async function updateAcademicSettings(data: {
  anonymousGrading?: boolean;
  strictInvigilation?: boolean;
  autoPublishResults?: boolean;
  lockGradesAfterPublish?: boolean;
  minPassMark?: number;
  distinctionMark?: number;
  requireDailyAttendance?: boolean;
  notifyParentsOnAbsence?: boolean;
  absenceWarningThreshold?: number;
  periodsPerDay?: number;
  periodDurationMinutes?: number;
  schoolStartTime?: string;
  schoolEndTime?: string;
  breakSlots?: any;
  enableRemedialClasses?: boolean;
  remedialBeforeSchool?: boolean;
  remedialAfterSchool?: boolean;
  remedialWeekends?: boolean;
  remedialHolidays?: boolean;
  remedialStartTime?: string;
  remedialEndTime?: string;
}) {
  try {
    const tenantId = await requireTenantId();
    const ALLOWED = [
      "anonymousGrading", "strictInvigilation", "autoPublishResults", "lockGradesAfterPublish",
      "minPassMark", "distinctionMark", "requireDailyAttendance", "notifyParentsOnAbsence",
      "absenceWarningThreshold", "periodsPerDay", "periodDurationMinutes", "schoolStartTime",
      "schoolEndTime", "breakSlots", "enableRemedialClasses", "remedialBeforeSchool",
      "remedialAfterSchool", "remedialWeekends", "remedialHolidays", "remedialStartTime", "remedialEndTime",
    ];
    const clean: Record<string, any> = {};
    for (const k of ALLOWED) if (k in data) clean[k] = (data as any)[k];

    const current = await prisma.academicSettings.findUnique({ where: { tenantId } });
    const merged: any = { ...(current || {}), ...clean };
    const isTime = (v: any) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

    if ("minPassMark" in clean || "distinctionMark" in clean) {
      const pass = Number(merged.minPassMark), dist = Number(merged.distinctionMark);
      if (!(pass >= 0 && pass <= 100) || !(dist >= 0 && dist <= 100)) return { success: false, error: "Marks must be between 0 and 100." };
      if (dist <= pass) return { success: false, error: "Distinction mark must be higher than the pass mark." };
    }
    if ("absenceWarningThreshold" in clean && !(Number(clean.absenceWarningThreshold) >= 1)) {
      return { success: false, error: "Absence warning threshold must be at least 1 day." };
    }
    if ("periodsPerDay" in clean && !(clean.periodsPerDay >= 1 && clean.periodsPerDay <= 16)) {
      return { success: false, error: "Periods per day must be between 1 and 16." };
    }
    if ("periodDurationMinutes" in clean && !(clean.periodDurationMinutes >= 10 && clean.periodDurationMinutes <= 180)) {
      return { success: false, error: "Period duration must be between 10 and 180 minutes." };
    }
    if ("schoolStartTime" in clean || "schoolEndTime" in clean) {
      if (!isTime(merged.schoolStartTime) || !isTime(merged.schoolEndTime)) return { success: false, error: "Enter valid school start and end times." };
      if (merged.schoolEndTime <= merged.schoolStartTime) return { success: false, error: "School end time must be after the start time." };
    }
    if ("remedialStartTime" in clean || "remedialEndTime" in clean) {
      if (!isTime(merged.remedialStartTime) || !isTime(merged.remedialEndTime)) return { success: false, error: "Enter valid remedial start and end times." };
      if (merged.remedialEndTime <= merged.remedialStartTime) return { success: false, error: "Remedial end time must be after the start time." };
    }
    if ("breakSlots" in clean && !Array.isArray(clean.breakSlots)) return { success: false, error: "Invalid break slots." };

    await prisma.academicSettings.upsert({
      where: { tenantId },
      update: clean,
      create: { tenantId, ...clean },
    });

    revalidatePath("/dashboard/settings/academic/examinations");
    revalidatePath("/dashboard/settings/academic/attendance");
    revalidatePath("/dashboard/settings/academic/timetable");
    revalidatePath("/dashboard/settings/academic/remedial");
    return { success: true };
  } catch (error: any) {
    console.error("updateAcademicSettings error:", error);
    return { success: false, error: "Failed to save settings." };
  }
}
