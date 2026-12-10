import React from "react";
import { getHostelReportsData } from "./actions";
import ReportsClient from "./ReportsClient";

export default async function ReportsPage() {
  const { topCards, charts } = await getHostelReportsData();
  return (
    <ReportsClient
      topCards={topCards}
      occupancyByHostel={charts.occupancyByHostel}
      attendanceTrend={charts.attendanceTrend}
    />
  );
}
