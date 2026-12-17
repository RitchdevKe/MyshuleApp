import React from "react";
import { getOverviewData } from "./actions";
import OverviewClient from "./OverviewClient";
import { readFilter } from "../_lib/scope";

export default async function AcademicOverviewTab({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const overviewData = await getOverviewData(await readFilter(searchParams));
  return <OverviewClient initialData={overviewData} />;
}
