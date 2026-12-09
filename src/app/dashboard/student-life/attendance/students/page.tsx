import React from "react";
import { getStudentAttendanceList } from "@/app/actions/student-life/attendance";
import StudentsClient from "./StudentsClient";

export default async function StudentAttendanceTab(props: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const studentId = typeof searchParams?.student === "string" ? searchParams.student : null;
  const res = await getStudentAttendanceList();
  if (!res.success) {
    return (
      <div className="p-6">
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-600 p-4 rounded-xl font-bold">{res.error}</div>
      </div>
    );
  }
  return <StudentsClient students={res.students} termName={res.termName} initialStudentId={studentId} />;
}
