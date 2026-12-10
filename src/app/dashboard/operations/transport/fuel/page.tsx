import React from "react";
import FuelClient from "./FuelClient";
import { getFuelRecords, getVehicles } from "./actions";

export default async function FuelPage() {
  const [records, vehicles] = await Promise.all([getFuelRecords(), getVehicles()]);
  return <FuelClient records={records} vehicles={vehicles} />;
}
