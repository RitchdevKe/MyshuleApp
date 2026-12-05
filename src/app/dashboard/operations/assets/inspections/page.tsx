import React from "react";
import InspectionsClient from "./InspectionsClient";
import { getInspections, getFacilities } from "./actions";
import { requireTenantId } from "@/lib/tenant";

export default async function InspectionsPage() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const [inspections, facilities] = await Promise.all([
    getInspections(DEFAULT_TENANT_ID),
    getFacilities(DEFAULT_TENANT_ID),
  ]);

  return (
    <InspectionsClient 
      inspections={inspections} 
      facilities={facilities} 
      tenantId={DEFAULT_TENANT_ID} 
    />
  );
}
