import React from "react";
import DirectoryClient from "./DirectoryClient";
import { getStaff } from "./actions";

export default async function DirectoryPage() {
  const { staff, structures } = await getStaff();

  return <DirectoryClient initialStaff={JSON.parse(JSON.stringify(staff))} structures={structures} />;
}
