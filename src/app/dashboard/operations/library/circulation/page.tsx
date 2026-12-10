import React from "react";
import CirculationClient from "./CirculationClient";
import { getCirculationData } from "./actions";

export const dynamic = "force-dynamic";

export default async function CirculationPage() {
  const data = await getCirculationData();
  return <CirculationClient initialData={data} />;
}
