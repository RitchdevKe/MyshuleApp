import React from "react";
import ParentLoginClient from "@/components/auth/ParentLoginClient";
import { getLoginBranding } from "@/lib/login-branding";

export const dynamic = "force-dynamic";

export default async function ParentLoginPage() {
  const { schoolName, showSchoolName } = await getLoginBranding();
  return <ParentLoginClient schoolName={schoolName} showSchoolName={showSchoolName} />;
}
