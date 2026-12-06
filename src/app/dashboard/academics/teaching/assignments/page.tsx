import React from "react";
import { getAssignmentsData } from "@/app/actions/teaching";
import AssignmentsClient from "./AssignmentsClient";

export default async function AssignmentsPage() {
  const data = await getAssignmentsData();
  return <AssignmentsClient data={data} />;
}
