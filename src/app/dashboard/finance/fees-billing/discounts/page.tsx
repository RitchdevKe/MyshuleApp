import React from "react";
import DiscountClient from "./DiscountClient";
import { getDiscountedInvoices } from "./actions";
import { searchInvoices } from "../adjustments/actions";

export default async function DiscountsPage() {
  const [discounted, invoices] = await Promise.all([getDiscountedInvoices(), searchInvoices()]);
  return <DiscountClient initialInvoices={discounted} allInvoices={invoices.filter((i) => i.status !== "CANCELLED")} />;
}
