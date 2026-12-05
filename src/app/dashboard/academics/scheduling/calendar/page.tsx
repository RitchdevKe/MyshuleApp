import React from "react";
import prisma from "@/lib/prisma";
import { getAcademicYears } from "@/app/actions/academic";
import CalendarClient from "./CalendarClient";
import { requireTenantId } from "@/lib/tenant"; 

export default async function CalendarPage() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const academicYears = await getAcademicYears();

  // Ensuring top summary card can show real data by utilizing prisma if extra stats are needed
  const activeTermCount = await prisma.academicTerm.count({
    where: { tenantId: DEFAULT_TENANT_ID, isActiveTerm: true }
  });

  return <CalendarClient academicYears={academicYears} />;
}