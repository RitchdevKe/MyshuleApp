import { getCompetenciesData } from "@/app/actions/assessment";
import CompetenciesClient from "./CompetenciesClient";

export default async function CompetenciesPage() {
  const data = await getCompetenciesData();
  return <CompetenciesClient data={data} />;
}
