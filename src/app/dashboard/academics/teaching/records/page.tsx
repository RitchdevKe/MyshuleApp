import React from "react";
import { getTeachingRecordsData } from "@/app/actions/teaching";
import RecordsClient from "./RecordsClient";

export default async function RecordsPage() {
  const data = await getTeachingRecordsData();
  return <RecordsClient data={data} />;
}
