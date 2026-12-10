import React from "react";
import InspectionsClient from "./InspectionsClient";
import { getInspections, getFacilities } from "./actions";

export default async function InspectionsPage() {
  const [inspections, facilities] = await Promise.all([getInspections(), getFacilities()]);
  return <InspectionsClient inspections={inspections} facilities={facilities} />;
}
