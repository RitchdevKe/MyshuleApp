import React, { Suspense } from "react";
import { getPaymentStats, listPayments } from "./actions";
import PaymentsClient from "./payments-client";

export default async function PaymentsReceiptsPage() {
  const [list, stats] = await Promise.all([listPayments({}), getPaymentStats()]);
  return (
    <Suspense>
      <PaymentsClient initial={list} stats={stats} />
    </Suspense>
  );
}
