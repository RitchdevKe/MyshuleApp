"use server";

import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getActor, stampCreate, stampUpdate, audit, type Actor } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";
import { postJournal, reverseSource, LedgerError } from "@/lib/ledger";
import { moveStock, StockError } from "../../inventory/_lib/stock";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
export type GrnLine = { itemId: string; storeId: string; quantity: number; unitCost: number };

const TX = { maxWait: 15000, timeout: 30000 };
type Tx = Prisma.TransactionClient;

/**
 * GRN lines are stored as the StockMovement IN rows the receipt writes (reference = GRN number,
 * notes carry the unit cost), and the GRN's value is its GRN journal (Dr General Expenses / Cr Accounts Payable).
 * Schema request: a GoodsReceivedNoteItem table would hold the lines properly.
 */
async function decorate(tenantId: string, grns: { id: string; grnNumber: string }[]) {
  if (!grns.length) return new Map<string, { lines: unknown[]; value: number; entryNumber: string | null }>();
  const [moves, journals] = await Promise.all([
    prisma.stockMovement.findMany({
      where: { tenantId, movementType: "IN", reference: { in: grns.map((g) => g.grnNumber) } },
      include: { item: { select: { name: true, unit: true } }, destinationStore: { select: { name: true } } },
    }),
    prisma.journalEntry.findMany({
      where: { tenantId, sourceType: "GRN", sourceId: { in: grns.map((g) => g.id) }, reversalOfId: null },
      select: { sourceId: true, entryNumber: true, lines: { select: { debit: true } } },
    }),
  ]);
  const out = new Map<string, { lines: unknown[]; value: number; entryNumber: string | null }>();
  for (const g of grns) {
    const j = journals.find((x) => x.sourceId === g.id);
    out.set(g.id, {
      lines: moves
        .filter((m) => m.reference === g.grnNumber)
        .map((m) => ({ item: m.item.name, unit: m.item.unit, store: m.destinationStore?.name ?? "", quantity: m.quantity, notes: m.notes })),
      value: j ? j.lines.reduce((s, l) => s + l.debit, 0) : 0,
      entryNumber: j?.entryNumber ?? null,
    });
  }
  return out;
}

export async function getGRNs() {
  const tenantId = await requireTenantId();
  const grns = await prisma.goodsReceivedNote.findMany({
    where: { tenantId },
    include: { purchaseOrder: true, supplier: true },
    orderBy: { createdAt: "desc" },
  });
  const extra = await decorate(tenantId, grns);
  return grns.map((g) => ({ ...g, ...extra.get(g.id) }));
}

/** POs goods can be received against (issued / sent / partly received). */
export async function getPurchaseOrders() {
  const tenantId = await requireTenantId();
  return prisma.purchaseOrder.findMany({
    where: { tenantId, status: { notIn: ["DRAFT", "CANCELLED"] } },
    include: { supplier: true },
    orderBy: { poNumber: "asc" },
  });
}

export async function getReceivingOptions() {
  const tenantId = await requireTenantId();
  const [items, stores] = await Promise.all([
    prisma.inventoryItem.findMany({ where: { tenantId, status: "ACTIVE" }, select: { id: true, name: true, unit: true, unitCost: true }, orderBy: { name: "asc" } }),
    prisma.store.findMany({ where: { tenantId, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { items, stores };
}

/** Recomputes a PO's status from the value received on its live (not cancelled) GRNs. */
async function refreshPoStatus(tx: Tx, actor: Actor, poId: string) {
  const po = await tx.purchaseOrder.findFirst({ where: { id: poId, tenantId: actor.tenantId }, include: { grns: { where: { status: { not: "CANCELLED" } }, select: { id: true } } } });
  if (!po || po.status === "CANCELLED") return;
  const ids = po.grns.map((g) => g.id);
  const lines = ids.length
    ? await tx.journalLine.findMany({ where: { journalEntry: { tenantId: actor.tenantId, sourceType: "GRN", sourceId: { in: ids }, reversalOfId: null } }, select: { debit: true } })
    : [];
  const received = lines.reduce((s, l) => s + l.debit, 0);
  const status = received <= 0 ? (po.status === "COMPLETED" || po.status === "PARTIALLY_FULFILLED" ? "SENT" : po.status) : received + 0.005 >= po.totalAmount ? "COMPLETED" : "PARTIALLY_FULFILLED";
  if (status !== po.status) await tx.purchaseOrder.updateMany({ where: { id: poId, tenantId: actor.tenantId }, data: { status, ...stampUpdate(actor) } });
}

function parseDate(s: string) {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createGRN(data: {
  grnNumber: string;
  poId: string;
  receivedBy: string;
  condition: string;
  status: string;
  receivedDate: string;
  lines: GrnLine[];
}): Promise<Result<{ id: string; entryNumber: string; value: number }>> {
  const actor = await getActor();
  const grnNumber = (data.grnNumber || "").trim();
  const receivedBy = (data.receivedBy || "").trim();
  const date = parseDate(data.receivedDate);
  const status = data.status === "DISCREPANCY" ? "DISCREPANCY" : "COMPLETED";
  if (!grnNumber) return { ok: false, error: "GRN number is required." };
  if (!receivedBy) return { ok: false, error: "Who received the goods?" };
  if (!date) return { ok: false, error: "Received date is not valid." };
  if (date.getTime() > Date.now() + 86400000) return { ok: false, error: "Received date cannot be in the future." };
  const lines = (data.lines || []).filter((l) => l.itemId);
  if (!lines.length) return { ok: false, error: "Add at least one item received." };
  for (const l of lines) {
    if (!l.storeId) return { ok: false, error: "Choose the store each item goes into." };
    if (!Number.isInteger(Number(l.quantity)) || Number(l.quantity) <= 0) return { ok: false, error: "Quantities must be whole numbers above 0." };
    if (!Number.isFinite(Number(l.unitCost)) || Number(l.unitCost) < 0) return { ok: false, error: "Unit cost cannot be negative." };
  }
  const value = Math.round(lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0) * 100) / 100;
  if (value <= 0) return { ok: false, error: "The received value must be above 0 (check unit costs)." };

  const po = await prisma.purchaseOrder.findFirst({ where: { id: data.poId || "", tenantId: actor.tenantId }, include: { supplier: { select: { name: true } } } });
  if (!po) return { ok: false, error: "Choose the purchase order these goods are for." };
  if (po.status === "CANCELLED" || po.status === "DRAFT") return { ok: false, error: `PO ${po.poNumber} is ${po.status.toLowerCase()}; goods can only be received on an issued PO.` };
  if (await prisma.goodsReceivedNote.findUnique({ where: { grnNumber }, select: { id: true } })) return { ok: false, error: `GRN number ${grnNumber} is already used.` };

  try {
    const res = await prisma.$transaction(async (tx) => {
      const grn = await tx.goodsReceivedNote.create({
        data: {
          tenantId: actor.tenantId,
          ...stampCreate(actor),
          grnNumber,
          poId: po.id,
          supplierId: po.supplierId,
          receivedBy,
          condition: (data.condition || "GOOD").trim() || "GOOD",
          status,
          receivedDate: date,
        },
      });
      for (const l of lines) {
        await moveStock(tx, actor, {
          movementType: "IN",
          itemId: l.itemId,
          quantity: Number(l.quantity),
          destinationStoreId: l.storeId,
          reference: grnNumber,
          notes: `GRN ${grnNumber} / ${po.poNumber} from ${po.supplier.name} @ unit cost ${Number(l.unitCost).toFixed(2)}`,
          date,
        });
      }
      const je = await postJournal(tx, actor, {
        date,
        description: `Goods received ${grnNumber} on ${po.poNumber} (${po.supplier.name})`,
        sourceType: "GRN",
        sourceId: grn.id,
        lines: [
          { systemKey: "GENERAL_EXPENSES", debit: value, description: `GRN ${grnNumber}` },
          { systemKey: "ACCOUNTS_PAYABLE", credit: value, description: `Owed to ${po.supplier.name}` },
        ],
      });
      await refreshPoStatus(tx, actor, po.id);
      return { id: grn.id, entryNumber: je.entryNumber };
    }, TX);
    await audit(actor, "CREATE", "GoodsReceivedNote", res.id, { grnNumber, po: po.poNumber, value, journal: res.entryNumber, lines: lines.length });
    return { ok: true, data: { ...res, value }, message: `GRN ${grnNumber} saved: stock updated and journal ${res.entryNumber} posted (KES ${value.toLocaleString()}).` };
  } catch (e) {
    if (e instanceof StockError || e instanceof LedgerError) return { ok: false, error: e.message };
    console.error("createGRN failed", e);
    return { ok: false, error: "Could not save the GRN. Please try again." };
  }
}

/** Edits the receipt details only; items, PO and value are fixed once stock and the journal are posted. */
export async function updateGRN(id: string, data: { receivedBy: string; condition: string; status: string; receivedDate: string }): Promise<Result> {
  const actor = await getActor();
  const receivedBy = (data.receivedBy || "").trim();
  const date = parseDate(data.receivedDate);
  if (!receivedBy) return { ok: false, error: "Who received the goods?" };
  if (!date) return { ok: false, error: "Received date is not valid." };
  const status = data.status === "DISCREPANCY" ? "DISCREPANCY" : "COMPLETED";
  const res = await prisma.goodsReceivedNote.updateMany({
    where: { id, tenantId: actor.tenantId, status: { not: "CANCELLED" } },
    data: { receivedBy, condition: (data.condition || "GOOD").trim() || "GOOD", status, receivedDate: date, ...stampUpdate(actor) },
  });
  if (!res.count) return { ok: false, error: "GRN not found or already cancelled." };
  await audit(actor, "UPDATE", "GoodsReceivedNote", id, { status, receivedBy });
  return { ok: true, message: "GRN updated." };
}

/** Cancels a GRN: takes the received stock back out, reverses its journal, and resets the PO status. */
export async function cancelGRN(id: string, reason = "GRN cancelled"): Promise<Result> {
  const actor = await getActor();
  const grn = await prisma.goodsReceivedNote.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!grn) return { ok: false, error: "GRN not found." };
  if (grn.status === "CANCELLED") return { ok: false, error: "This GRN is already cancelled." };
  try {
    await prisma.$transaction(async (tx) => {
      const moves = await tx.stockMovement.findMany({ where: { tenantId: actor.tenantId, movementType: "IN", reference: grn.grnNumber } });
      for (const m of moves) {
        await moveStock(tx, actor, {
          movementType: "OUT",
          itemId: m.itemId,
          quantity: m.quantity,
          sourceStoreId: m.destinationStoreId,
          reference: `${grn.grnNumber}-CANCEL`,
          notes: `Reversal of GRN ${grn.grnNumber}: ${reason}`,
        });
      }
      await reverseSource(tx, actor, "GRN", grn.id, reason);
      await tx.goodsReceivedNote.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: "CANCELLED", ...stampUpdate(actor) } });
      await refreshPoStatus(tx, actor, grn.poId);
    }, TX);
  } catch (e) {
    if (e instanceof StockError) return { ok: false, error: `Cannot cancel: some of the received stock has already been issued. ${e.message}` };
    if (e instanceof LedgerError) return { ok: false, error: e.message };
    console.error("cancelGRN failed", e);
    return { ok: false, error: "Could not cancel the GRN. Please try again." };
  }
  await audit(actor, "CANCEL", "GoodsReceivedNote", id, { grnNumber: grn.grnNumber, reason });
  return { ok: true, message: `GRN ${grn.grnNumber} cancelled: stock taken back out and journal reversed.` };
}
