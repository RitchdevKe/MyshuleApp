import React from "react";
import InterviewsClient from "./InterviewsClient";
import { getInterviewsData } from "@/app/actions/hr/recruitment";

export default async function InterviewsPage() {
  const { interviews, applicants, staff } = await getInterviewsData();
  return <InterviewsClient initialInterviews={interviews} applicants={applicants} staff={staff} />;
}
