import React from "react";
import StudentLoginClient from "@/components/auth/StudentLoginClient";
import { getLoginBranding } from "@/lib/login-branding";

export const dynamic = "force-dynamic";

export default async function StudentLoginPage() {
  const { schoolName, showSchoolName } = await getLoginBranding();
  return <StudentLoginClient schoolName={schoolName} showSchoolName={showSchoolName} />;
}
