import type { Prisma } from "@prisma/client";
import { stampCreate, type Actor } from "@/lib/ownership";

/**
 * Stock engine (server-only). Every change to an InventoryBalance writes a StockMovement in the
 * same transaction, so the movement log always explains the balance.
 * Used by Inventory (movements, issues) and Procurement (GRN receipts).
 */
type Tx = Prisma.TransactionClient;

export class StockError extends Error {}

async function checkRefs(tx: Tx, actor: Actor, itemId: string, storeIds: (string | null | undefined)[]) {
  const item = await tx.inventoryItem.findFirst({ where: { id: itemId, tenantId: actor.tenantId }, select: { id: true, name: true, unit: true } });
  if (!item) throw new StockError("Item not found.");
  for (const sid of storeIds) {
    if (!sid) continue;
    const store = await tx.store.findFirst({ where: { id: sid, tenantId: actor.tenantId }, select: { id: true } });
    if (!store) throw new StockError("Store not found.");
  }
  return item;
}

async function addBalance(tx: Tx, actor: Actor, storeId: string, itemId: string, qty: number) {
  await tx.inventoryBalance.upsert({
    where: { storeId_itemId: { storeId, itemId } },
    create: { tenantId: actor.tenantId, storeId, itemId, quantity: qty },
    update: { quantity: { increment: qty } },
  });
}

/** Decrements only when enough is on hand (atomic), else throws StockError. */
async function takeBalance(tx: Tx, actor: Actor, storeId: string, itemId: string, qty: number, itemName: string, unit: string) {
  const res = await tx.inventoryBalance.updateMany({
    where: { tenantId: actor.tenantId, storeId, itemId, quantity: { gte: qty } },
    data: { quantity: { decrement: qty } },
  });
  if (res.count === 0) {
    const bal = await tx.inventoryBalance.findFirst({ where: { tenantId: actor.tenantId, storeId, itemId }, select: { quantity: true } });
    throw new StockError(`Not enough ${itemName} in that store: ${bal?.quantity ?? 0} ${unit} on hand, ${qty} requested.`);
  }
}

export type MoveInput = {
  movementType: "IN" | "OUT" | "TRANSFER";
  itemId: string;
  quantity: number;
  sourceStoreId?: string | null;
  destinationStoreId?: string | null;
  reference?: string | null;
  notes?: string | null;
  date?: Date;
};

/** Applies one stock movement (balance change + StockMovement row). */
export async function moveStock(tx: Tx, actor: Actor, m: MoveInput) {
  const qty = Math.trunc(Number(m.quantity));
  if (!Number.isFinite(qty) || qty <= 0) throw new StockError("Quantity must be a whole number above 0.");
  const src = m.movementType === "IN" ? null : m.sourceStoreId || null;
  const dst = m.movementType === "OUT" ? null : m.destinationStoreId || null;
  if (m.movementType !== "IN" && !src) throw new StockError("Choose the store the stock leaves from.");
  if (m.movementType !== "OUT" && !dst) throw new StockError("Choose the store the stock goes to.");
  if (m.movementType === "TRANSFER" && src === dst) throw new StockError("Source and destination stores must differ.");
  const item = await checkRefs(tx, actor, m.itemId, [src, dst]);

  if (src) await takeBalance(tx, actor, src, m.itemId, qty, item.name, item.unit);
  if (dst) await addBalance(tx, actor, dst, m.itemId, qty);

  return tx.stockMovement.create({
    data: {
      tenantId: actor.tenantId,
      ...stampCreate(actor),
      movementType: m.movementType,
      itemId: m.itemId,
      quantity: qty,
      sourceStoreId: src,
      destinationStoreId: dst,
      reference: m.reference?.trim() || null,
      notes: m.notes?.trim() || null,
      date: m.date ?? new Date(),
    },
  });
}
