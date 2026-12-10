import React from "react";
import { getFacilities } from "./actions";
import FacilitiesClient from "./FacilitiesClient";

export default async function FacilitiesPage() {
  const facilities = await getFacilities();
  return <FacilitiesClient facilities={facilities} />;
}
