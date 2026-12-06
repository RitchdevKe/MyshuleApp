import React from "react";
import { getTeachingWorkspace } from "@/app/actions/teaching";
import WorkspaceClient from "./WorkspaceClient";

export default async function TeachingWorkspacePage(props: { searchParams?: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const sp = await props.searchParams;
  const data = await getTeachingWorkspace(typeof sp?.staffId === "string" ? sp.staffId : null);
  return <WorkspaceClient data={data} />;
}
