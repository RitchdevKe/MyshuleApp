import React from "react";
import RefundsClient from "./RefundsClient";
import { getRefunds, getReversals } from "./actions";

export default async function RefundsReversalsPage() {
  const [refunds, reversals] = await Promise.all([getRefunds(), getReversals()]);
  return <RefundsClient refunds={refunds} reversals={reversals} />;
}
