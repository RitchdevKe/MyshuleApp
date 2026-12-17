import React from "react";
import BuilderClient from "./BuilderClient";
import { getCustomReportForEdit } from "./actions";

export const dynamic = "force-dynamic";

export default async function BuilderPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const initial = id ? await getCustomReportForEdit(id) : null;
  return <BuilderClient initial={initial} />;
}
