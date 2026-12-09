import React from "react";
import { getFeeStructures, getAcademicYears, getClasses } from "./actions";
import FeeStructuresClient from "./FeeStructuresClient";

export default async function FeeStructuresPage() {
  const [feeStructures, academicYears, classes] = await Promise.all([getFeeStructures(), getAcademicYears(), getClasses()]);
  return <FeeStructuresClient initialData={feeStructures} academicYears={academicYears} classes={classes} />;
}
