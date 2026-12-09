import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import SalaryStructuresClient from "./SalaryStructuresClient";

export default async function SalaryStructuresPage() {
  const { tenantId } = await getActor();
  const [structures, staff] = await Promise.all([
    prisma.salaryStructure.findMany({
      where: { tenantId },
      select: { id: true, name: true, baseRangeMin: true, baseRangeMax: true, grade: true, department: true, createdById: true },
      orderBy: [{ baseRangeMin: "asc" }, { name: "asc" }],
    }),
    prisma.staff.findMany({
      where: { tenantId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, employeeNumber: true, jobTitle: true, department: true, salaryStructureId: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ]);
  const names = await userNames(tenantId, structures.map((s) => s.createdById));

  return (
    <SalaryStructuresClient
      initialStructures={structures.map((s) => ({ ...s, addedBy: s.createdById ? names.get(s.createdById) ?? null : null }))}
      initialStaff={staff}
    />
  );
}
