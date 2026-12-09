import { getDisciplineOverview } from "@/app/actions/student-life/discipline";
import OverviewClient from "./OverviewClient";

export default async function DisciplineWelfareOverviewPage() {
  const data = await getDisciplineOverview();
  return <OverviewClient data={data} />;
}
