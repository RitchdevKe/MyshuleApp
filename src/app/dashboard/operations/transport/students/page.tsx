import React from "react";
import { getTransportAssignments, getRoutesData, getUnassignedStudents } from "./actions";
import StudentTransportClient from "./ClientPage";

export const dynamic = "force-dynamic";

export default async function StudentTransportPage() {
  const [students, routesData, unassignedStudents] = await Promise.all([
    getTransportAssignments(),
    getRoutesData(),
    getUnassignedStudents(),
  ]);
  return (
    <StudentTransportClient
      initialStudents={students}
      routes={routesData.map((r) => r.name)}
      routesData={routesData}
      unassignedStudents={unassignedStudents}
    />
  );
}
