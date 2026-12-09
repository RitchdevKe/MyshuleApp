import React from "react";
import AdjustmentsClient from "./AdjustmentsClient";
import { getRecentAdjustments, searchInvoices } from "./actions";

export default async function AdjustmentsPage() {
  const [adjustments, invoices] = await Promise.all([getRecentAdjustments(), searchInvoices()]);
  return <AdjustmentsClient adjustments={adjustments} invoices={invoices} />;
}
