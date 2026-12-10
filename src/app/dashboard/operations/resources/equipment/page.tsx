import { getResourceData } from "../actions";
import BookingsClient from "../_components/BookingsClient";

export const dynamic = "force-dynamic";

export default async function EquipmentPage() {
  const data = await getResourceData();
  return <BookingsClient kind="EQUIPMENT" initialData={data} />;
}
