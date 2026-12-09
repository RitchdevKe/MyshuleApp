import React from "react";
import OnboardingClient from "./OnboardingClient";
import { getOnboardingData } from "@/app/actions/hr/recruitment";

export default async function OnboardingPage() {
  const data = await getOnboardingData();
  return <OnboardingClient initialHires={data.onboardings} hiredWithoutOnboarding={data.hiredWithoutOnboarding} nextEmployeeNumber={data.nextEmployeeNumber} />;
}
