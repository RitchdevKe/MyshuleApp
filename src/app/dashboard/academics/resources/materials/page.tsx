import { getResourcesData } from "@/app/actions/resources";
import ResourceClient from "../ResourceClient";

export default async function MaterialsPage() {
  const data = await getResourcesData("MATERIAL");
  return <ResourceClient data={data} />;
}
