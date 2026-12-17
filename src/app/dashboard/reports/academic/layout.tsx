import React from "react";
import AcademicReportsShell from "./_lib/AcademicShell";
import { getAcademicFilterOptions } from "./layout-actions";

export default async function AcademicReportsLayout({ children }: { children: React.ReactNode }) {
  const options = await getAcademicFilterOptions();
  return <AcademicReportsShell options={options}>{children}</AcademicReportsShell>;
}
