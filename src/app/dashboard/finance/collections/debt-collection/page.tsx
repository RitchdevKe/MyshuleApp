import React from "react";
import { getDebtors } from "./actions";
import DebtorsClient from "./DebtorsClient";

export default async function DebtCollectionPage() {
  const data = await getDebtors();
  return <DebtorsClient data={data} />;
}
