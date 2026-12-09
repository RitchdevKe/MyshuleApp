import PositionsClient from "./PositionsClient";
import { getPositionsPageData } from "../actions";

export const dynamic = "force-dynamic";

export default async function PositionsPage() {
  const data = await getPositionsPageData();
  return <PositionsClient {...data} />;
}
