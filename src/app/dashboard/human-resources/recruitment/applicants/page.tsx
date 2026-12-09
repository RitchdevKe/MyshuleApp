import React from "react";
import ApplicantsClient from "./ApplicantsClient";
import { getApplicantsData } from "@/app/actions/hr/recruitment";

export default async function ApplicantsPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const [{ job }, data] = await Promise.all([searchParams, getApplicantsData()]);
  return <ApplicantsClient {...data} initialJobFilter={job && data.jobs.some((j) => j.id === job) ? job : "All"} />;
}
