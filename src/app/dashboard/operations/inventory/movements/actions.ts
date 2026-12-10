"use server";

import prisma from "@/lib/prisma";
import { getActor, audit } from "@/lib/ownership";
import { moveStock, StockError } from "../_lib/stock";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

/** Records a manual stock movement (receipt adjustment, write-off or transfer between stores). */
export async function createStockMovement(data: {
  movementType: "IN" | "OUT" | "TRANSFER";
  itemId: string;
  quantity: number;
  sourceStoreId?: string | null;
  destinationStoreId?: string | null;
  reference?: string;
  notes?: string;
}): Promise<Result<unknown>> {
  const actor = await getActor();
  if (!["IN", "OUT", "TRANSFER"].includes(data.movementType)) return { ok: false, error: "Choose a movement type." };
  if (!data.itemId) return { ok: false, error: "Choose an item." };
  if (data.movementType !== "TRANSFER" && !(data.notes || "").trim()) return { ok: false, error: "Give a reason for a manual stock adjustment." };
  try {
    const movement = await prisma.$transaction((tx) => moveStock(tx, actor, data), { maxWait: 15000, timeout: 30000 });
    await audit(actor, "CREATE", "StockMovement", movement.id, { type: movement.movementType, itemId: movement.itemId, quantity: movement.quantity });
    const row = await prisma.stockMovement.findFirst({
      where: { id: movement.id, tenantId: actor.tenantId },
      include: { item: true, sourceStore: true, destinationStore: true },
    });
    return { ok: true, data: { ...row, addedBy: actor.name }, message: "Stock movement recorded." };
  } catch (e) {
    if (e instanceof StockError) return { ok: false, error: e.message };
    console.error("createStockMovement failed", e);
    return { ok: false, error: "Could not record the movement. Please try again." };
  }
}
