import React from "react";
import AssetRegisterClient from "./AssetRegisterClient";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getAssets } from "./actions";

export default async function AssetRegisterPage() {
  const tenantId = await requireTenantId();
  const [assets, facilities] = await Promise.all([
    getAssets(),
    prisma.facility.findMany({ where: { tenantId }, select: { id: true, name: true, status: true }, orderBy: { name: "asc" } }),
  ]);
  return <AssetRegisterClient initialAssets={assets} facilities={facilities} />;
}
