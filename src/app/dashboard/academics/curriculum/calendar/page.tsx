import React from "react";
import { getAcademicYears } from "@/app/actions/academic";
import AcademicClient from "@/app/dashboard/registration/school-structure/academic/AcademicClient";

export const metadata = {
  title: "Calendar | Curriculum",
};

// Same academic year/term manager as Registration > School Structure > Academic Years.
export default async function CalendarPage() {
  const academicYears = await getAcademicYears();
  return <AcademicClient academicYears={academicYears} />;
}
