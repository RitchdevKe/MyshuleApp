"use server";

import prisma from "@/lib/prisma";
import { getActor, stampUpdate, audit } from "@/lib/ownership";
import { moveStock, StockError } from "../_lib/stock";

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
const TX = { maxWait: 15000, timeout: 30000 };

async function nextIssueNumber() {
  const prefix = `ISS-${new Date().getFullYear()}-`;
  const count = await prisma.stockIssue.count({ where: { issueNumber: { startsWith: prefix } } });
  for (let n = count + 1; n < count + 50; n++) {
    const c = `${prefix}${String(n).padStart(4, "0")}`;
    if (!(await prisma.stockIssue.findUnique({ where: { issueNumber: c }, select: { id: true } }))) return c;
  }
  return `${prefix}${Date.now()}`;
}

/** Issues stock out of a store: StockIssue + StockMovement OUT + balance decrement, all or nothing. Over-issue is refused. */
export async function createStockIssue(data: {
  itemId: string;
  storeId: string;
  quantity: number;
  issuedTo: string;
  department?: string;
  notes?: string;
}): Promise<Result<unknown>> {
  const actor = await getActor();
  const issuedTo = (data.issuedTo || "").trim();
  const quantity = Number(data.quantity);
  if (!data.itemId) return { ok: false, error: "Choose the item to issue." };
  if (!data.storeId) return { ok: false, error: "Choose the source store." };
  if (!Number.isInteger(quantity) || quantity <= 0) return { ok: false, error: "Quantity must be a whole number above 0." };
  if (issuedTo.length < 2) return { ok: false, error: "Who is the stock issued to?" };
  const issueNumber = await nextIssueNumber();
  try {
    const issue = await prisma.$transaction(async (tx) => {
      await moveStock(tx, actor, {
        movementType: "OUT",
        itemId: data.itemId,
        quantity,
        sourceStoreId: data.storeId,
        reference: issueNumber,
        notes: `Stock issue to ${issuedTo}${data.department ? ` (${data.department})` : ""}`,
      });
      return tx.stockIssue.create({
        data: {
          tenantId: actor.tenantId,
          createdById: actor.userId, // `department` here is the receiving department, so no stampCreate
          updatedById: actor.userId,
          issueNumber,
          itemId: data.itemId,
          storeId: data.storeId,
          quantity,
          issuedTo,
          department: data.department?.trim() || null,
          notes: data.notes?.trim() || null,
          status: "COMPLETED",
        },
        include: { item: { select: { name: true, unit: true } }, store: { select: { name: true } } },
      });
    }, TX);
    await audit(actor, "CREATE", "StockIssue", issue.id, { issueNumber, itemId: data.itemId, quantity, issuedTo });
    return { ok: true, data: issue, message: `${issueNumber}: ${quantity} ${issue.item.unit} of ${issue.item.name} issued to ${issuedTo}.` };
  } catch (e) {
    if (e instanceof StockError) return { ok: false, error: e.message };
    console.error("createStockIssue failed", e);
    return { ok: false, error: "Could not issue the stock. Please try again." };
  }
}

/** Reverses an issue (goods returned / issued in error): puts the stock back and marks the issue RETURNED. */
export async function deleteStockIssue(id: string): Promise<Result> {
  const actor = await getActor();
  const issue = await prisma.stockIssue.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!issue) return { ok: false, error: "Issue not found." };
  if (issue.status !== "COMPLETED") return { ok: false, error: `This issue is already ${issue.status.toLowerCase()}.` };
  try {
    await prisma.$transaction(async (tx) => {
      const done = await tx.stockIssue.updateMany({ where: { id, tenantId: actor.tenantId, status: "COMPLETED" }, data: { status: "RETURNED", ...stampUpdate(actor) } });
      if (!done.count) throw new StockError("This issue was already reversed.");
      await moveStock(tx, actor, {
        movementType: "IN",
        itemId: issue.itemId,
        quantity: issue.quantity,
        destinationStoreId: issue.storeId,
        reference: `${issue.issueNumber}-RETURN`,
        notes: `Return of ${issue.issueNumber} from ${issue.issuedTo}`,
      });
    }, TX);
  } catch (e) {
    if (e instanceof StockError) return { ok: false, error: e.message };
    console.error("deleteStockIssue failed", e);
    return { ok: false, error: "Could not reverse the issue. Please try again." };
  }
  await audit(actor, "REVERSE", "StockIssue", id, { issueNumber: issue.issueNumber });
  return { ok: true, message: `${issue.issueNumber} reversed: stock returned to the store.` };
}
