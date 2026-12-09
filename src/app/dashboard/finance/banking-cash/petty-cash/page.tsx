import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import { PettyCashClient } from "./PettyCashClient";
import { ledgerBalances } from "../_lib/ledger-read";

export const dynamic = "force-dynamic";

export default async function PettyCashPage() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const [accounts, transactions, expenseAccounts, banks, pettyLedger] = await Promise.all([
    prisma.pettyCashAccount.findMany({ where: { tenantId }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
    prisma.pettyCashTransaction.findMany({ where: { account: { tenantId } }, include: { account: { select: { name: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 200 }),
    prisma.chartOfAccount.findMany({ where: { tenantId, accountType: "EXPENSE", isActive: true }, select: { id: true, accountCode: true, accountName: true }, orderBy: { accountCode: "asc" } }),
    prisma.bankAccount.findMany({ where: { tenantId, isActive: true, chartOfAccountId: { not: null } }, select: { id: true, bankName: true, accountNumber: true } }),
    prisma.chartOfAccount.findFirst({ where: { tenantId, systemKey: "PETTY_CASH" }, select: { id: true } }),
  ]);
  const ledger = pettyLedger ? (await ledgerBalances(tenantId, [pettyLedger.id])).get(pettyLedger.id)?.balance ?? 0 : 0;
  const names = await userNames(tenantId, transactions.map((t) => t.createdById));
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  return (
    <PettyCashClient
      accounts={accounts.map((a) => ({
        id: a.id,
        name: a.name,
        balance: a.balance,
        isActive: a.isActive,
        spentThisMonth: transactions.filter((t) => t.accountId === a.id && t.type === "OUT" && t.date >= monthStart).reduce((s, t) => s + t.amount, 0),
      }))}
      ledgerBalance={ledger}
      transactions={transactions.map((t) => ({ id: t.id, accountId: t.accountId, accountName: t.account.name, type: t.type, amount: t.amount, description: t.description, date: t.date.toISOString(), by: t.createdById ? names.get(t.createdById) ?? null : null }))}
      expenseAccounts={expenseAccounts.map((e) => ({ id: e.id, label: `${e.accountCode} ${e.accountName}` }))}
      sources={[{ value: "CASH", label: "1000 Cash on Hand" }, { value: "BANK", label: "1010 Bank (main)" }, ...banks.map((b) => ({ value: `bank:${b.id}`, label: `${b.bankName} ${b.accountNumber}` }))]}
    />
  );
}
