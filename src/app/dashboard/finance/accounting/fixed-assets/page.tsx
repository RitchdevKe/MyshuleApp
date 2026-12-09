import React from "react";
import prisma from "@/lib/prisma";
import { getActor } from "@/lib/ownership";
import FixedAssetsClient from "./RegisterAssetModal";

export const dynamic = "force-dynamic";

export default async function FixedAssetsPage() {
  const { tenantId } = await getActor();
  const [assets, postings, ledger] = await Promise.all([
    prisma.asset.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
    prisma.journalEntry.findMany({ where: { tenantId, sourceType: "FIXED_ASSET" }, select: { sourceId: true, entryNumber: true } }),
    prisma.journalLine.aggregate({
      where: { account: { tenantId, accountType: "ASSET", accountName: { equals: "Fixed Assets", mode: "insensitive" } }, journalEntry: { tenantId, status: "POSTED" } },
      _sum: { debit: true, credit: true },
    }),
  ]);
  const posted = new Map(postings.map((p) => [p.sourceId, p.entryNumber]));
  return (
    <FixedAssetsClient
      assets={assets.map((a) => ({
        id: a.id, assetTag: a.assetTag, name: a.name, category: a.category, status: a.status, condition: a.condition,
        cost: a.purchaseCost, purchaseDate: a.purchaseDate?.toISOString() ?? null, journal: posted.get(a.id) ?? null,
      }))}
      ledgerCost={(ledger._sum.debit ?? 0) - (ledger._sum.credit ?? 0)}
    />
  );
}
