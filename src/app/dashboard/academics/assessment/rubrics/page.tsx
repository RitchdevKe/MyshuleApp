import { getRubricsData } from "@/app/actions/assessment";
import RubricsClient from "./RubricsClient";

export default async function RubricsPage() {
  const data = await getRubricsData();
  return <RubricsClient data={data} />;
}
