import { getCbcData } from "@/app/actions/assessment";
import CbcClient from "./CbcClient";

export default async function CbcPage() {
  const data = await getCbcData();
  return <CbcClient data={data} />;
}
