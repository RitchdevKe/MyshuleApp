"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit, type Actor } from "@/lib/ownership";
import { postJournal, reverseSource, ensureLedgerSetup, LedgerError, type PostLine } from "@/lib/ledger";
import type { Prisma } from "@prisma/client";

/**
 * Petty cash (sourceType PETTY_CASH). Every petty cash box posts to the system Petty Cash account (1005).
 *   Top-up / opening float  Dr Petty Cash          Cr Cash on Hand, Bank or a bank account's ledger account
 *   Expense                 Dr chosen expense acct  Cr Petty Cash
 * PettyCashAccount.balance is kept in step inside the same transaction; an expense can never exceed it.
 * A top-up funded from one of the school's bank accounts also adds an OUT bank transaction (reference PETTY:<id>)
 * so the withdrawal shows up in the bank reconciliation; it has no journal of its own.
 */
type Result = { success: true; message: string } | { success: false; error: string; fieldErrors?: Record<string, string> };
const TX = { maxWait: 15000, timeout: 30000 };
const PATH = "/dashboard/finance/banking-cash";

function fail(e: unknown, fallback: string): Result {
  if (e instanceof LedgerError) return { success: false, error: e.message };
  console.error(fallback, e);
  return { success: false, error: fallback };
}

/** source: "CASH" | "BANK" | "bank:<bankAccountId>" */
async function fundingLine(tx: Prisma.TransactionClient, actor: Actor, source: string): Promise<{ line: PostLine; bankAccountId: string | null }> {
  if (source === "CASH" || source === "BANK") return { line: { systemKey: source }, bankAccountId: null };
  if (source.startsWith("bank:")) {
    const bank = await tx.bankAccount.findFirst({ where: { id: source.slice(5), tenantId: actor.tenantId, isActive: true } });
    if (!bank?.chartOfAccountId) throw new LedgerError("Choose an active bank account that has a ledger account.");
    return { line: { accountId: bank.chartOfAccountId }, bankAccountId: bank.id };
  }
  throw new LedgerError("Choose where the money comes from.");
}

async function topUpInTx(tx: Prisma.TransactionClient, actor: Actor, accountId: string, accountName: string, amount: number, date: Date, source: string, description: string) {
  const { line, bankAccountId } = await fundingLine(tx, actor, source);
  const t = await tx.pettyCashTransaction.create({ data: { accountId, ...stampCreate(actor), type: "IN", amount, date, description } });
  await tx.pettyCashAccount.updateMany({ where: { id: accountId, tenantId: actor.tenantId }, data: { balance: { increment: amount }, ...stampUpdate(actor) } });
  await postJournal(tx, actor, {
    date,
    description: `Petty cash top-up - ${accountName}: ${description}`,
    sourceType: "PETTY_CASH",
    sourceId: t.id,
    lines: [{ systemKey: "PETTY_CASH", debit: amount }, { ...line, credit: amount }],
  });
  if (bankAccountId) {
    await tx.bankTransaction.create({ data: { bankAccountId, ...stampCreate(actor), type: "OUT", amount, date, description: `Petty cash top-up - ${accountName}`, reference: `PETTY:${t.id}` } });
  }
  return t;
}

export async function createPettyCashAccount(d: { name: string; openingFloat?: number; source?: string; date?: string }): Promise<Result> {
  const actor = await getActor();
  const name = d.name?.trim();
  const fe: Record<string, string> = {};
  if (!name) fe.name = "Name is required.";
  if (d.openingFloat !== undefined && (isNaN(d.openingFloat) || d.openingFloat < 0)) fe.openingFloat = "Opening float cannot be negative.";
  if (d.openingFloat && !d.source) fe.source = "Choose where the float comes from.";
  if (name && (await prisma.pettyCashAccount.count({ where: { tenantId: actor.tenantId, name: { equals: name, mode: "insensitive" } } }))) fe.name = "A petty cash box with this name already exists.";
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };
  try {
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    const acc = await prisma.$transaction(async (tx) => {
      await ensureLedgerSetup(tx, actor);
      const a = await tx.pettyCashAccount.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), name: name!, balance: 0 } });
      if (d.openingFloat && d.openingFloat > 0) await topUpInTx(tx, actor, a.id, a.name, d.openingFloat, d.date ? new Date(d.date) : new Date(), d.source!, "Opening float");
      return a;
    }, TX);
    await audit(actor, "CREATE", "PettyCashAccount", acc.id, { name: acc.name, openingFloat: d.openingFloat ?? 0 });
    revalidatePath(PATH, "layout");
    return { success: true, message: `Petty cash box "${acc.name}" created.` };
  } catch (e) {
    return fail(e, "Failed to create petty cash box");
  }
}

export async function topUpFloat(d: { accountId: string; amount: number; source: string; date: string; description?: string }): Promise<Result> {
  const actor = await getActor();
  const fe: Record<string, string> = {};
  if (!(d.amount > 0)) fe.amount = "Amount must be greater than 0.";
  if (!d.source) fe.source = "Choose where the money comes from.";
  if (!d.date || isNaN(new Date(d.date).getTime())) fe.date = "Enter a valid date.";
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };
  const acc = await prisma.pettyCashAccount.findFirst({ where: { id: d.accountId, tenantId: actor.tenantId } });
  if (!acc) return { success: false, error: "Petty cash box not found." };
  if (!acc.isActive) return { success: false, error: "This petty cash box is closed." };
  try {
    await ensureLedgerSetup(prisma, actor);
    const t = await prisma.$transaction((tx) => topUpInTx(tx, actor, acc.id, acc.name, d.amount, new Date(d.date), d.source, d.description?.trim() || "Float top-up"), TX);
    await audit(actor, "CREATE", "PettyCashTransaction", t.id, { kind: "TOP_UP", amount: d.amount, source: d.source, accountId: acc.id });
    revalidatePath(PATH, "layout");
    return { success: true, message: `Float topped up by KSh ${d.amount.toLocaleString()} and posted.` };
  } catch (e) {
    return fail(e, "Failed to top up the float");
  }
}

export async function logExpense(d: { accountId: string; amount: number; description: string; category: string; requestedBy: string; date: string; expenseAccountId?: string }): Promise<Result> {
  const actor = await getActor();
  const fe: Record<string, string> = {};
  if (!(d.amount > 0)) fe.amount = "Amount must be greater than 0.";
  if (!d.description?.trim()) fe.description = "Description is required.";
  if (!d.requestedBy?.trim()) fe.requestedBy = "Who requested it?";
  if (!d.date || isNaN(new Date(d.date).getTime())) fe.date = "Enter a valid date.";
  const acc = await prisma.pettyCashAccount.findFirst({ where: { id: d.accountId, tenantId: actor.tenantId } });
  if (!acc) return { success: false, error: "Petty cash box not found." };
  if (!fe.amount && d.amount > acc.balance) fe.amount = `Only KSh ${acc.balance.toLocaleString()} is left in this box. Top it up first.`;
  if (d.expenseAccountId) {
    const ok = await prisma.chartOfAccount.count({ where: { id: d.expenseAccountId, tenantId: actor.tenantId, accountType: "EXPENSE", isActive: true } });
    if (!ok) fe.expenseAccountId = "Choose an expense account.";
  }
  if (Object.keys(fe).length) return { success: false, error: "Please fix the highlighted fields.", fieldErrors: fe };
  if (!acc.isActive) return { success: false, error: "This petty cash box is closed." };
  const date = new Date(d.date);
  const description = `[${d.category || "General"}] ${d.description.trim()} (Req by: ${d.requestedBy.trim()})`.slice(0, 300);
  try {
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    const t = await prisma.$transaction(async (tx) => {
      // Conditional decrement: fails if another expense used the money in the meantime.
      const upd = await tx.pettyCashAccount.updateMany({ where: { id: acc.id, tenantId: actor.tenantId, balance: { gte: d.amount } }, data: { balance: { decrement: d.amount }, ...stampUpdate(actor) } });
      if (upd.count !== 1) throw new LedgerError("Not enough money in this petty cash box.");
      const row = await tx.pettyCashTransaction.create({ data: { accountId: acc.id, ...stampCreate(actor), type: "OUT", amount: d.amount, date, description } });
      await postJournal(tx, actor, {
        date,
        description: `Petty cash - ${acc.name}: ${description}`,
        sourceType: "PETTY_CASH",
        sourceId: row.id,
        lines: [d.expenseAccountId ? { accountId: d.expenseAccountId, debit: d.amount } : { systemKey: "GENERAL_EXPENSES", debit: d.amount }, { systemKey: "PETTY_CASH", credit: d.amount }],
      });
      return row;
    }, TX);
    await audit(actor, "CREATE", "PettyCashTransaction", t.id, { kind: "EXPENSE", amount: d.amount, accountId: acc.id });
    revalidatePath(PATH, "layout");
    return { success: true, message: `Expense of KSh ${d.amount.toLocaleString()} recorded and posted.` };
  } catch (e) {
    return fail(e, "Failed to record the expense");
  }
}

/** Voids a petty cash transaction: reverses its journal, restores the balance and removes the row. */
export async function voidPettyCashTransaction(id: string, reason: string): Promise<Result> {
  const actor = await getActor();
  if (!reason?.trim()) return { success: false, error: "Give a reason." };
  const t = await prisma.pettyCashTransaction.findFirst({ where: { id, account: { tenantId: actor.tenantId } }, include: { account: true } });
  if (!t) return { success: false, error: "Transaction not found." };
  try {
    await ensureLedgerSetup(prisma, actor); // outside the transaction: first-time setup is slow over the network
    await prisma.$transaction(async (tx) => {
      if (t.type === "IN") {
        const upd = await tx.pettyCashAccount.updateMany({ where: { id: t.accountId, tenantId: actor.tenantId, balance: { gte: t.amount } }, data: { balance: { decrement: t.amount }, ...stampUpdate(actor) } });
        if (upd.count !== 1) throw new LedgerError("Part of this top-up has already been spent, so it cannot be voided.");
        const bankRow = await tx.bankTransaction.findFirst({ where: { reference: `PETTY:${t.id}`, bankAccount: { tenantId: actor.tenantId } } });
        if (bankRow?.isReconciled) throw new LedgerError("The bank withdrawal for this top-up is already reconciled.");
        if (bankRow) await tx.bankTransaction.delete({ where: { id: bankRow.id } });
      } else {
        await tx.pettyCashAccount.updateMany({ where: { id: t.accountId, tenantId: actor.tenantId }, data: { balance: { increment: t.amount }, ...stampUpdate(actor) } });
      }
      await reverseSource(tx, actor, "PETTY_CASH", t.id, reason.trim());
      await tx.pettyCashTransaction.delete({ where: { id: t.id } });
    }, TX);
    await audit(actor, "DELETE", "PettyCashTransaction", id, { reason: reason.trim(), amount: t.amount, type: t.type });
    revalidatePath(PATH, "layout");
    return { success: true, message: "Transaction voided and its journal reversed." };
  } catch (e) {
    return fail(e, "Failed to void the transaction");
  }
}

/** Renames or closes/reopens a box. A box with money in it cannot be closed. */
export async function updatePettyCashAccount(id: string, d: { name: string; isActive: boolean }): Promise<Result> {
  const actor = await getActor();
  const acc = await prisma.pettyCashAccount.findFirst({ where: { id, tenantId: actor.tenantId } });
  if (!acc) return { success: false, error: "Petty cash box not found." };
  const name = d.name?.trim();
  if (!name) return { success: false, error: "Name is required.", fieldErrors: { name: "Name is required." } };
  if (await prisma.pettyCashAccount.count({ where: { tenantId: actor.tenantId, id: { not: id }, name: { equals: name, mode: "insensitive" } } }))
    return { success: false, error: "A petty cash box with this name already exists.", fieldErrors: { name: "Name already used." } };
  if (!d.isActive && acc.balance > 0) return { success: false, error: `Bank or spend the remaining KSh ${acc.balance.toLocaleString()} before closing this box.` };
  await prisma.pettyCashAccount.updateMany({ where: { id, tenantId: actor.tenantId }, data: { name, isActive: d.isActive, ...stampUpdate(actor) } });
  await audit(actor, "UPDATE", "PettyCashAccount", id, { name, isActive: d.isActive });
  revalidatePath(PATH, "layout");
  return { success: true, message: "Petty cash box updated." };
}
