import React from "react";
import { getReportOptions } from "@/app/actions/student-life/attendance";
import ReportsClient from "./ReportsClient";

export default async function AttendanceReportsTab() {
  const options = await getReportOptions();
  return <ReportsClient options={options} />;
}
