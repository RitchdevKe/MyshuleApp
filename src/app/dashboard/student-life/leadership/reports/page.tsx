import React from "react";
import ReportsClient from "./ReportsClient";
import { getLeadershipReportData } from "../actions";

export const dynamic = "force-dynamic";

export default async function LeadershipReportsPage() {
  const data = await getLeadershipReportData();
  return (
    <div className="p-6">
      <ReportsClient data={data} />
    </div>
  );
}
