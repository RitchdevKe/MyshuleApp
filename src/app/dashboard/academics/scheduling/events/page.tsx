import React from "react";
import { getEvents } from "@/app/actions/scheduling";
import EventsClient from "./EventsClient";

export default async function EventsPage(props: { searchParams?: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const sp = await props.searchParams;
  const events = await getEvents();
  return <EventsClient events={events.map((e) => ({ ...e, date: e.date.toISOString() }))} openNew={sp?.new === "1"} />;
}
