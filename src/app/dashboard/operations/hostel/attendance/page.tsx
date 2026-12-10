import React from "react";
import { getBoardingStudents, getAttendance } from "./actions";
import AttendanceClient from "./AttendanceClient";

export default async function AttendancePage() {
  const [studentsRes, attendanceRes] = await Promise.all([getBoardingStudents(), getAttendance(new Date())]);
  const students = studentsRes.success ? studentsRes.data : [];
  const attendance = attendanceRes.success ? attendanceRes.data : [];
  return <AttendanceClient students={students} initialAttendance={attendance} />;
}
