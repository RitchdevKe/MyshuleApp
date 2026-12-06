import React from "react";
import { getTimetableEditorData } from "@/app/actions/scheduling";
import TimetableEditor from "./TimetableEditor";

export default async function TimetablesPage(props: { searchParams?: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const sp = await props.searchParams;
  const termId = typeof sp?.termId === "string" ? sp.termId : null;
  const streamId = typeof sp?.streamId === "string" ? sp.streamId : null;
  const data = await getTimetableEditorData(termId);
  return <TimetableEditor key={data.selectedTermId || "none"} data={data} initialStreamId={streamId} />;
}
