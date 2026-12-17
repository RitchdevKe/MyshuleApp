import React from "react";
import RolesClient from "./RolesClient";
import { getRolesWithCounts } from "@/app/actions/rolesAndPermissions";

export default async function RolesPage() {
  const roles = await getRolesWithCounts();
  return <RolesClient initialRoles={roles} />;
}
