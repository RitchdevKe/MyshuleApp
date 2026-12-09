import ParticipationClient from "./ParticipationClient";
import { getParticipation } from "@/app/actions/student-life/activities";

export default async function ParticipationPage() {
  const rows = await getParticipation();
  return <ParticipationClient rows={rows} />;
}
