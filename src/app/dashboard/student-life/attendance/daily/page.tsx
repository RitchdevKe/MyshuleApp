import React from "react";
import DailyAttendanceClient from "./DailyAttendanceClient";
import { getRollCall } from "./actions";

export default async function DailyAttendanceTab(props: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const dateStr = typeof searchParams?.date === "string" ? searchParams.date : undefined;
  const streamId = typeof searchParams?.streamId === "string" ? searchParams.streamId : undefined;

  const result = await getRollCall(dateStr, streamId);

  if (!result.success || !result.data) {
    return (
      <div className="p-6">
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-600 p-4 rounded-xl font-bold">
          {result.error || "Failed to load the roll call."}
        </div>
      </div>
    );
  }

  // Keyed so switching stream or date resets the client's unsaved marks.
  return <DailyAttendanceClient key={`${result.data.streamId}-${result.data.date}`} initialData={result.data} />;
}
