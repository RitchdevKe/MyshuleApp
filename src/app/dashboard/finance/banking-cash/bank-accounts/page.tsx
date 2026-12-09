import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import { ledgerBalances } from "../_lib/ledger-read";
import BankAccountsClient from "./BankAccountsClient";

export const dynamic = "force-dynamic";

export default async function BankAccountsPage() {
  const actor = await getActor();
  const tenantId = actor.tenantId;

  const [rawAccounts, coa] = await Promise.all([
    prisma.bankAccount.findMany({ where: { tenantId }, orderBy: [{ isActive: "desc" }, { bankName: "asc" }] }),
    prisma.chartOfAccount.findMany({ where: { tenantId, isActive: true }, select: { id: true, accountCode: true, accountName: true, accountType: true, systemKey: true }, orderBy: { accountCode: "asc" } }),
  ]);
  const transactions = await prisma.bankTransaction.findMany({
    where: { bankAccount: { tenantId } },
    include: { bankAccount: { select: { accountName: true, bankName: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 100,
  });

  const coaIds = rawAccounts.map((a) => a.chartOfAccountId).filter((x): x is string => !!x);
  const balances = await ledgerBalances(tenantId, coaIds);
  const thirty = new Date();
  thirty.setDate(thirty.getDate() - 30);
  const recent = await prisma.bankTransaction.groupBy({
    by: ["bankAccountId", "type"],
    where: { bankAccount: { tenantId }, date: { gte: thirty } },
    _sum: { amount: true },
  });
  const coaById = new Map(coa.map((c) => [c.id, c]));
  const names = await userNames(tenantId, [...rawAccounts.map((a) => a.createdById), ...transactions.map((t) => t.createdById)]);

  const accounts = rawAccounts.map((acc) => {
    const ledger = acc.chartOfAccountId ? coaById.get(acc.chartOfAccountId) : undefined;
    const sumOf = (type: "IN" | "OUT") => recent.find((r) => r.bankAccountId === acc.id && r.type === type)?._sum.amount ?? 0;
    return {
      id: acc.id,
      bankName: acc.bankName,
      accountName: acc.accountName,
      accountNumber: acc.accountNumber,
      branchName: acc.branchName,
      swiftCode: acc.swiftCode,
      currency: acc.currency,
      isActive: acc.isActive,
      ledgerLabel: ledger ? `${ledger.accountCode} ${ledger.accountName}` : null,
      isSystemLedger: ledger?.systemKey === "BANK",
      balance: acc.chartOfAccountId ? balances.get(acc.chartOfAccountId)?.balance ?? 0 : 0,
      in30d: sumOf("IN"),
      out30d: sumOf("OUT"),
      addedBy: acc.createdById ? names.get(acc.createdById) ?? null : null,
    };
  });

  const systemBankTaken = rawAccounts.some((a) => a.chartOfAccountId && coaById.get(a.chartOfAccountId)?.systemKey === "BANK");

  return (
    <BankAccountsClient
      accounts={accounts}
      systemBankTaken={systemBankTaken}
      ledgerAccounts={coa.filter((c) => !coaIds.includes(c.id)).map((c) => ({ id: c.id, label: `${c.accountCode} ${c.accountName}`, type: c.accountType, systemKey: c.systemKey }))}
      transactions={transactions.map((t) => ({
        id: t.id,
        bankAccountId: t.bankAccountId,
        accountName: `${t.bankAccount.bankName} - ${t.bankAccount.accountName}`,
        type: t.type,
        amount: t.amount,
        description: t.description,
        reference: t.reference,
        date: t.date.toISOString(),
        isReconciled: t.isReconciled,
        addedBy: t.createdById ? names.get(t.createdById) ?? null : null,
      }))}
    />
  );
}
