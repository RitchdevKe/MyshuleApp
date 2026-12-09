import React from "react";
import StatementClient from "./StatementClient";
import { getStudents } from "./actions";

export default async function StatementsPage({ searchParams }: { searchParams: Promise<{ studentId?: string }> }) {
  const [{ studentId }, students] = await Promise.all([searchParams, getStudents()]);
  return <StatementClient students={students} initialStudentId={studentId && students.some((s) => s.id === studentId) ? studentId : ""} />;
}
