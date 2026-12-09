"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getActor, stampCreate, audit } from "@/lib/ownership";
import { postJournal, ensureLedgerSetup, LedgerError, type SystemKey } from "@/lib/ledger";

type Result = { success: true; id?: string; entryNumber?: string } | { success: false; error: string; field?: string };
const TX = { maxWait: 15000, timeout: 30000 };
const PATH = "/dashboard/finance/accounting/fixed-assets";
const CATEGORIES = ["Motor Vehicles", "Computers & IT", "Buildings", "Library", "Furniture", "Equipment", "Other"];
const STATUSES = ["ACTIVE", "MAINTENANCE", "RETIRED", "LOST"];
/** Where the money for the asset came from. NONE records the asset without touching the ledger. */
const FUNDING: Record<string, SystemKey | null> = { BANK: "BANK", CASH: "CASH", MOBILE_MONEY: "MOBILE_MONEY", ACCOUNTS_PAYABLE: "ACCOUNTS_PAYABLE", OPENING: "RETAINED_EARNINGS", NONE: null };

export async function registerAsset(data: { assetTag: string; name: string; category: string; purchaseCost: number; purchaseDate: string; status: string; funding: string }): Promise<Result> {
  try {
    const actor = await getActor();
    const assetTag = String(data.assetTag ?? "").trim();
    const name = String(data.name ?? "").trim();
    const cost = Math.round(Number(data.purchaseCost) * 100) / 100;
    if (!assetTag) return { success: false, field: "assetTag", error: "Asset tag is required." };
    if (!name) return { success: false, field: "name", error: "Asset name is required." };
    if (!CATEGORIES.includes(data.category)) return { success: false, field: "category", error: "Choose a category." };
    if (!Number.isFinite(cost) || cost < 0) return { success: false, field: "purchaseCost", error: "Enter a cost of zero or more." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.purchaseDate ?? "")) return { success: false, field: "purchaseDate", error: "Purchase date is required." };
    if (!STATUSES.includes(data.status)) return { success: false, field: "status", error: "Choose a status." };
    if (!(data.funding in FUNDING)) return { success: false, field: "funding", error: "Choose how the asset was paid for." };
    const [y, m, d] = data.purchaseDate.split("-").map(Number);
    const purchaseDate = new Date(y, m - 1, d, 12, 0, 0);
    if (purchaseDate.getTime() > Date.now() + 86400000) return { success: false, field: "purchaseDate", error: "Purchase date cannot be in the future." };
    const funding = FUNDING[data.funding];
    const tagTaken = await prisma.asset.findFirst({ where: { assetTag }, select: { id: true } });
    if (tagTaken) return { success: false, field: "assetTag", error: "That asset tag is already used." };

    const out = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.create({ data: { tenantId: actor.tenantId, assetTag, name, category: data.category, purchaseCost: cost, purchaseDate, status: data.status, condition: "GOOD" } });
      let entryNumber: string | undefined;
      if (funding && cost > 0) {
        await ensureLedgerSetup(tx, actor);
        let fa = await tx.chartOfAccount.findFirst({ where: { tenantId: actor.tenantId, accountType: "ASSET", accountName: { equals: "Fixed Assets", mode: "insensitive" } } });
        if (!fa) {
          const codeTaken = await tx.chartOfAccount.findFirst({ where: { tenantId: actor.tenantId, accountCode: "1500" } });
          fa = await tx.chartOfAccount.create({ data: { tenantId: actor.tenantId, accountCode: codeTaken ? `1500-${Date.now() % 10000}` : "1500", accountName: "Fixed Assets", accountType: "ASSET", description: "Property, plant and equipment at cost", ...stampCreate(actor) } });
        }
        const je = await postJournal(tx, actor, {
          date: purchaseDate,
          description: `Asset ${assetTag} - ${name}`,
          sourceType: "FIXED_ASSET",
          sourceId: asset.id,
          lines: [{ accountId: fa.id, debit: cost }, { systemKey: funding, credit: cost }],
        });
        entryNumber = je.entryNumber;
      }
      return { asset, entryNumber };
    }, TX);
    await audit(actor, "CREATE", "Asset", out.asset.id, { assetTag, name, cost, funding: data.funding, journal: out.entryNumber ?? null });
    revalidatePath(PATH);
    return { success: true, id: out.asset.id, entryNumber: out.entryNumber };
  } catch (e: any) {
    if (e instanceof LedgerError) return { success: false, error: e.message };
    if (e?.code === "P2002") return { success: false, field: "assetTag", error: "That asset tag is already used." };
    console.error("registerAsset", e);
    return { success: false, error: "Could not register the asset." };
  }
}

export async function updateAssetStatus(id: string, status: string): Promise<Result> {
  try {
    const actor = await getActor();
    if (!STATUSES.includes(status)) return { success: false, error: "Choose a valid status." };
    const res = await prisma.asset.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status } });
    if (!res.count) return { success: false, error: "Asset not found." };
    await audit(actor, "UPDATE", "Asset", id, { status });
    revalidatePath(PATH);
    return { success: true, id };
  } catch (e) {
    console.error("updateAssetStatus", e);
    return { success: false, error: "Could not update the asset." };
  }
}
