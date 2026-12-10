import React from "react";
import { getGRNs, getPurchaseOrders, getReceivingOptions } from "./actions";
import GrnClient from "./components/GrnClient";

export default async function GoodsReceivedPage() {
  const [grns, purchaseOrders, options] = await Promise.all([getGRNs(), getPurchaseOrders(), getReceivingOptions()]);
  return <GrnClient initialGRNs={grns} purchaseOrders={purchaseOrders} items={options.items} stores={options.stores} />;
}
