import React from "react";
import { getUnallocatedPayments } from "./actions";
import AllocationList from "./AllocationList";

export default async function PaymentAllocationPage() {
  const data = await getUnallocatedPayments();
  return <AllocationList initial={data} />;
}
