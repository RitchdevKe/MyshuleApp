import React from "react";
import OrgChartClient from "./OrgChartClient";
import { getOrgChartStaff } from "@/app/actions/hr/employees";

export default async function OrgChartPage() {
  const staff = await getOrgChartStaff();

  return (
    <div className="space-y-6">
      <OrgChartClient staff={staff} />
    </div>
  );
}
