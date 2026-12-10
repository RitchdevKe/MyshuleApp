import React from "react";
import WorkOrdersClient from "./WorkOrdersClient";
import { getWorkOrders, getFacilities, getAssets } from "./actions";

export default async function WorkOrdersPage() {
  const [workOrders, facilities, assets] = await Promise.all([getWorkOrders(), getFacilities(), getAssets()]);
  return <WorkOrdersClient initialWorkOrders={workOrders} facilities={facilities} assets={assets} />;
}
