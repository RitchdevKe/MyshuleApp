import React from "react";
import MaintenanceClient from "./MaintenanceClient";
import { getMaintenanceRecords, getAssets } from "./actions";

export default async function MaintenancePage() {
  const [records, assets] = await Promise.all([getMaintenanceRecords(), getAssets()]);
  return <MaintenanceClient records={records} assets={assets} />;
}
