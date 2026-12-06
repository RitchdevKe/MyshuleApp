import { getContinuousData } from "@/app/actions/assessment";
import ContinuousClient from "./ContinuousClient";

export default async function ContinuousAssessmentPage() {
  const data = await getContinuousData();
  return <ContinuousClient data={data} />;
}
