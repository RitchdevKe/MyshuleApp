import ActivityRegistryClient from "../_components/ActivityRegistryClient";
import { getActivityRegistry } from "@/app/actions/student-life/activities";

export default async function SportsPage() {
  const data = await getActivityRegistry("SPORT");
  return <ActivityRegistryClient kind="SPORT" data={data} />;
}
