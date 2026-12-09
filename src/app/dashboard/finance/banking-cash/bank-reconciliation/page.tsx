import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import ReconciliationClient from "./ReconciliationClient";

export const dynamic = "force-dynamic";

export default async function BankReconciliationPage() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const [accounts, transactions, reconciliations] = await Promise.all([
    prisma.bankAccount.findMany({ where: { tenantId, isActive: true }, select: { id: true, bankName: true, accountName: true, accountNumber: true, chartOfAccountId: true }, orderBy: { bankName: "asc" } }),
    prisma.bankTransaction.findMany({ where: { bankAccount: { tenantId }, isReconciled: false }, orderBy: { date: "asc" } }),
    prisma.bankReconciliation.findMany({ where: { bankAccount: { tenantId } }, include: { bankAccount: { select: { bankName: true, accountNumber: true } }, _count: { select: { transactions: true } } }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  const names = await userNames(tenantId, reconciliations.map((r) => r.createdById));
  return (
    <ReconciliationClient
      accounts={accounts.map((a) => ({ id: a.id, label: `${a.bankName} - ${a.accountName} (${a.accountNumber})`, linked: !!a.chartOfAccountId }))}
      transactions={transactions.map((t) => ({ id: t.id, bankAccountId: t.bankAccountId, date: t.date.toISOString(), description: t.description, reference: t.reference, amount: t.amount, type: t.type }))}
      history={reconciliations.map((r) => ({
        id: r.id,
        account: `${r.bankAccount.bankName} ${r.bankAccount.accountNumber}`,
        statementDate: r.statementDate.toISOString(),
        statementBalance: r.statementBalance,
        systemBalance: r.systemBalance,
        difference: r.difference,
        status: r.status,
        items: r._count.transactions,
        by: r.createdById ? names.get(r.createdById) ?? null : null,
        at: r.createdAt.toISOString(),
      }))}
    />
  );
}
