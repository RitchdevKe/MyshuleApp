import { getResourcesData } from "@/app/actions/resources";
import ResourceClient from "../ResourceClient";

export default async function PastPapersPage() {
  const data = await getResourcesData("PAST_PAPER");
  return <ResourceClient data={data} />;
}
