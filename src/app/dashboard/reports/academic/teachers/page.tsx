import React from "react";
import TeachersClient from "./TeachersClient";
import { getTeachersReportData } from "./actions";
import { readFilter } from "../_lib/scope";

export default async function AcademicTeachersTab({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const data = await getTeachersReportData(await readFilter(searchParams));
  return <TeachersClient data={data} />;
}
