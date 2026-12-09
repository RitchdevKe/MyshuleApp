import ActivityRegistryClient from "../_components/ActivityRegistryClient";
import { getActivityRegistry } from "@/app/actions/student-life/activities";

export default async function ClubsPage() {
  const data = await getActivityRegistry("CLUB");
  return <ActivityRegistryClient kind="CLUB" data={data} />;
}
