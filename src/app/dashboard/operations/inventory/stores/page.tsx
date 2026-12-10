import React from "react";
import StoreClient from "./StoreClient";
import { getStores, getStaffList } from "./actions";

export default async function StoresPage() {
  const [stores, staffList] = await Promise.all([getStores(), getStaffList()]);
  return <StoreClient stores={stores} staffList={staffList} />;
}
