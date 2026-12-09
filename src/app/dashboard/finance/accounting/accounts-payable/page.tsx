import React from "react";
import prisma from "@/lib/prisma";
import { getActor, userNames } from "@/lib/ownership";
import BillsClient, { type BillRow } from "./BillsClient";

export const dynamic = "force-dynamic";
const BILL_STATUSES = ["OPEN", "OVERDUE", "PAID", "CANCELLED"];

export default async function AccountsPayablePage() {
  const { tenantId } = await getActor();
  const [bills, accounts, postings, commitments, ledger] = await Promise.all([
    prisma.purchaseOrder.findMany({ where: { tenantId, status: { in: BILL_STATUSES } }, include: { supplier: true }, orderBy: { issueDate: "desc" }, take: 500 }),
    prisma.chartOfAccount.findMany({ where: { tenantId, isActive: true, accountType: { in: ["EXPENSE", "ASSET"] } }, orderBy: { accountCode: "asc" }, select: { id: true, accountCode: true, accountName: true, accountType: true, systemKey: true } }),
    prisma.journalEntry.findMany({ where: { tenantId, sourceType: { in: ["SUPPLIER_BILL", "BILL_PAYMENT"] } }, select: { sourceId: true, sourceType: true, entryNumber: true, createdById: true, reversalOfId: true } }),
    prisma.purchaseOrder.aggregate({ where: { tenantId, status: { notIn: [...BILL_STATUSES, "DRAFT"] } }, _sum: { totalAmount: true }, _count: true }),
    prisma.journalLine.aggregate({ where: { account: { tenantId, systemKey: "ACCOUNTS_PAYABLE" }, journalEntry: { tenantId, status: "POSTED" } }, _sum: { debit: true, credit: true } }),
  ]);
  const names = await userNames(tenantId, postings.map((p) => p.createdById));
  const billPost = new Map(postings.filter((p) => p.sourceType === "SUPPLIER_BILL" && !p.reversalOfId).map((p) => [p.sourceId, p]));
  const payPost = new Map(postings.filter((p) => p.sourceType === "BILL_PAYMENT" && !p.reversalOfId).map((p) => [p.sourceId, p]));
  const now = new Date();
  const rows: BillRow[] = bills.map((b) => {
    const bp = billPost.get(b.id);
    const pp = payPost.get(b.id);
    const overdue = (b.status === "OPEN" || b.status === "OVERDUE") && !!b.deliveryDate && b.deliveryDate < now;
    return {
      id: b.id,
      supplier: b.supplier?.name ?? "Unknown",
      ref: b.poNumber,
      billDate: b.issueDate.toISOString(),
      dueDate: b.deliveryDate?.toISOString() ?? null,
      amount: b.totalAmount,
      status: b.status === "OVERDUE" ? "OPEN" : b.status,
      overdue,
      journal: bp?.entryNumber ?? null,
      paymentJournal: pp?.entryNumber ?? null,
      recordedBy: bp?.createdById ? names.get(bp.createdById) ?? null : null,
    };
  });
  const ledgerPayable = (ledger._sum.credit ?? 0) - (ledger._sum.debit ?? 0);
  return (
    <BillsClient
      bills={rows}
      accounts={accounts}
      ledgerPayable={ledgerPayable}
      commitments={{ count: commitments._count, amount: commitments._sum.totalAmount ?? 0 }}
    />
  );
}
