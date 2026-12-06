import React from "react";
import { getPeriods } from "@/app/actions/scheduling";
import PeriodsClient from "./PeriodsClient";

export default async function PeriodsPage() {
  const periods = await getPeriods();
  return <PeriodsClient periods={periods} />;
}
