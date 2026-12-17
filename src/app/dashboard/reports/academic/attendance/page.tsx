import React from "react";
import AttendanceClient from "./AttendanceClient";
import { getAttendanceReportData } from "./actions";
import { readFilter } from "../_lib/scope";

export default async function AcademicAttendanceTab({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const data = await getAttendanceReportData(await readFilter(searchParams));
  return <AttendanceClient initialData={data} />;
}
