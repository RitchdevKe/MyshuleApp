import React from "react";
import JobOpeningsClient from "./JobOpeningsClient";
import { getJobOpenings } from "@/app/actions/hr/recruitment";

export default async function JobOpeningsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const [{ new: openNew }, jobOpenings] = await Promise.all([searchParams, getJobOpenings()]);
  return <JobOpeningsClient initialJobOpenings={jobOpenings} openNew={openNew === "1"} />;
}
