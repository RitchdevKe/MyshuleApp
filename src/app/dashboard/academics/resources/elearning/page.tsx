import { getResourcesData } from "@/app/actions/resources";
import ResourceClient from "../ResourceClient";

export default async function ElearningPage() {
  const data = await getResourcesData("ELEARNING");
  return <ResourceClient data={data} />;
}
