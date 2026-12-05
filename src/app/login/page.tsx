import React from "react";
import LoginClient from "./LoginClient";
import ParentLoginClient from "@/components/auth/ParentLoginClient";
import StudentLoginClient from "@/components/auth/StudentLoginClient";
import { getLoginBranding } from "@/lib/login-branding";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const { portal, backgroundUrl, schoolName, showSchoolName } = await getLoginBranding();

  if (portal === "parent") {
    return (
      <ParentLoginClient
        schoolName={schoolName}
        showSchoolName={showSchoolName}
      />
    );
  }

  if (portal === "student") {
    return (
      <StudentLoginClient
        schoolName={schoolName}
        showSchoolName={showSchoolName}
      />
    );
  }

  return (
    <LoginClient
      backgroundUrl={backgroundUrl}
      schoolName={schoolName}
      showSchoolName={showSchoolName}
    />
  );
}
