import { getResourcesData } from "@/app/actions/resources";
import ResourceClient from "../ResourceClient";

export default async function VideosPage() {
  const data = await getResourcesData("VIDEO");
  return <ResourceClient data={data} />;
}
