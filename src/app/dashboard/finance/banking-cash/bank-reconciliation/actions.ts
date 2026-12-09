"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { ledgerBalances } from "../_lib/ledger-read";

const endOfDay = (s: string) => new Date(`${s}T23:59:59.999`);

/** Ledger balance of the bank account's linked GL account up to the statement date. */
export async function ledgerBalanceAt(bankAccountId: string, statementDate: string) {
  const actor = await getActor();
  const bank = await prisma.bankAccount.findFirst({ where: { id: bankAccountId, tenantId: actor.tenantId }, select: { chartOfAccountId: true } });
  if (!bank?.chartOfAccountId || !statementDate) return { balance: 0, linked: !!bank?.chartOfAccountId };
  const b = await ledgerBalances(actor.tenantId, [bank.chartOfAccountId], endOfDay(statementDate));
  return { balance: b.get(bank.chartOfAccountId)?.balance ?? 0, linked: true };
}

/**
 * Saves a reconciliation. Items ticked as cleared (on the statement) are marked reconciled.
 * Uncleared items are timing differences:
 *   adjusted statement = statement balance + uncleared deposits - uncleared payments
 *   difference         = adjusted statement - ledger balance at the statement date
 * Status is COMPLETED when the difference is zero, otherwise DRAFT (saved for follow-up).
 */
export async function saveReconciliation(d: { bankAccountId: string; statementDate: string; statementBalance: number; clearedIds: string[] }) {
  const actor = await getActor();
  const fe: Record<string, string> = {};
  if (!d.bankAccountId) fe.bankAccountId = "Choose a bank account.";
  if (!d.statementDate || isNaN(new Date(d.statementDate).getTime())) fe.statementDate = "Enter the statement date.";
  if (d.statementBalance === null || d.statementBalance === undefined || isNaN(d.statementBalance)) fe.statementBalance = "Enter the closing balance on the statement.";
  if (Object.keys(fe).length) return { success: false as const, error: "Please fix the highlighted fields.", fieldErrors: fe };

  const bank = await prisma.bankAccount.findFirst({ where: { id: d.bankAccountId, tenantId: actor.tenantId } });
  if (!bank) return { success: false as const, error: "Bank account not found." };
  if (!bank.chartOfAccountId) return { success: false as const, error: "This bank account has no ledger account to reconcile against." };
  const asAt = endOfDay(d.statementDate);

  const open = await prisma.bankTransaction.findMany({ where: { bankAccountId: bank.id, isReconciled: false, date: { lte: asAt } } });
  const cleared = new Set(d.clearedIds.filter((id) => open.some((t) => t.id === id)));
  const uncleared = open.filter((t) => !cleared.has(t.id));
  const unclearedIn = uncleared.filter((t) => t.type === "IN").reduce((s, t) => s + t.amount, 0);
  const unclearedOut = uncleared.filter((t) => t.type === "OUT").reduce((s, t) => s + t.amount, 0);
  const ledger = (await ledgerBalances(actor.tenantId, [bank.chartOfAccountId], asAt)).get(bank.chartOfAccountId)?.balance ?? 0;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const adjusted = r2(d.statementBalance + unclearedIn - unclearedOut);
  const difference = r2(adjusted - ledger);

  try {
    const rec = await prisma.$transaction(async (tx) => {
      const row = await tx.bankReconciliation.create({
        data: {
          bankAccountId: bank.id,
          ...stampCreate(actor),
          statementDate: asAt,
          statementBalance: d.statementBalance,
          systemBalance: ledger,
          difference,
          status: difference === 0 ? "COMPLETED" : "DRAFT",
        },
      });
      if (cleared.size) {
        await tx.bankTransaction.updateMany({
          where: { id: { in: Array.from(cleared) }, bankAccountId: bank.id, isReconciled: false },
          data: { isReconciled: true, reconciliationId: row.id, ...stampUpdate(actor) },
        });
      }
      return row;
    }, { maxWait: 15000, timeout: 30000 });
    await audit(actor, "CREATE", "BankReconciliation", rec.id, { bankAccountId: bank.id, statementBalance: d.statementBalance, ledger, difference, cleared: cleared.size });
    revalidatePath("/dashboard/finance/banking-cash", "layout");
    return {
      success: true as const,
      message: difference === 0
        ? `Reconciled: statement agrees with the ledger. ${cleared.size} item(s) marked reconciled.`
        : `Saved as draft with a difference of KSh ${difference.toLocaleString()}. ${cleared.size} item(s) marked reconciled.`,
    };
  } catch (e) {
    console.error("saveReconciliation", e);
    return { success: false as const, error: "Failed to save the reconciliation." };
  }
}

/** Deletes a draft reconciliation and returns its items to unreconciled. Completed ones are kept. */
export async function deleteReconciliation(id: string) {
  const actor = await getActor();
  const rec = await prisma.bankReconciliation.findFirst({ where: { id, bankAccount: { tenantId: actor.tenantId } } });
  if (!rec) return { success: false as const, error: "Reconciliation not found." };
  if (rec.status === "COMPLETED") return { success: false as const, error: "Completed reconciliations are kept for the audit trail." };
  await prisma.$transaction([
    prisma.bankTransaction.updateMany({ where: { reconciliationId: id }, data: { isReconciled: false, reconciliationId: null, ...stampUpdate(actor) } }),
    prisma.bankReconciliation.deleteMany({ where: { id } }),
  ]);
  await audit(actor, "DELETE", "BankReconciliation", id, { difference: rec.difference });
  revalidatePath("/dashboard/finance/banking-cash", "layout");
  return { success: true as const, message: "Draft reconciliation removed; its items are unreconciled again." };
}
