import ElectionsClient from "./ElectionsClient";
import { getElectionsPageData } from "../actions";

export const dynamic = "force-dynamic";

export default async function ElectionsPage() {
  const data = await getElectionsPageData();
  return <ElectionsClient {...data} />;
}
