import EventsClient from "./EventsClient";
import { getActivityEvents } from "@/app/actions/student-life/activities";

export default async function EventsPage() {
  const events = await getActivityEvents();
  return <EventsClient initialEvents={events} />;
}
