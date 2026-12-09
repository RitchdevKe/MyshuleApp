import React from "react";
import BillingRunsClient from "./BillingRunsClient";
import { getBillingOptions, getBillingRuns } from "./actions";

export default async function BillingRunsPage() {
  const [billingRuns, { terms, feeStructures }] = await Promise.all([getBillingRuns(), getBillingOptions()]);
  return <BillingRunsClient billingRuns={billingRuns} terms={terms} feeStructures={feeStructures} />;
}
