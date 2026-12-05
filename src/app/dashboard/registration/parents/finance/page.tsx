import React from "react";
import FinanceClient from "./FinanceClient";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

// A parent is responsible for a child's fees when marked as paying fees for that child,
// or when nobody linked to the child is marked (then every linked parent/guardian sees it).

export default async function FinancePage() {
  const tenantId = await requireTenantId();
  const parents = await prisma.parent.findMany({
    where: { tenantId },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    select: {
      id: true, firstName: true, lastName: true, phonePrimary: true,
      students: {
        where: { tenantId },
        select: {
          isFinancialSponsor: true,
          student: {
            select: {
              id: true, firstName: true, lastName: true, admissionNumber: true,
              parents: { where: { isFinancialSponsor: true }, select: { id: true } },
              invoices: {
                where: { tenantId, status: { notIn: ["DRAFT", "CANCELLED"] } },
                select: { id: true, invoiceNumber: true, totalAmount: true, amountPaid: true, balanceDue: true, status: true, dueDate: true, issueDate: true },
              },
            },
          },
        },
      },
    },
  });

  const now = new Date();
  const data = parents.map(parent => {
    const linkedStudents: { name: string; isSponsor: boolean; responsible: boolean }[] = [];
    const invoices: any[] = [];
    for (const sp of parent.students) {
      const s = sp.student;
      const name = `${s.firstName} ${s.lastName}`.trim();
      const responsible = sp.isFinancialSponsor || s.parents.length === 0;
      linkedStudents.push({ name, isSponsor: sp.isFinancialSponsor, responsible });
      if (!responsible) continue;
      for (const inv of s.invoices) {
        invoices.push({
          ...inv,
          studentName: name,
          dueDate: inv.dueDate.toISOString(),
          issueDate: inv.issueDate.toISOString(),
        });
      }
    }
    invoices.sort((a, b) => b.issueDate.localeCompare(a.issueDate));
    const balance = Math.round(invoices.reduce((t, i) => t + Math.max(0, i.balanceDue), 0) * 100) / 100;
    const hasOverdue = invoices.some(i => i.balanceDue > 0 && new Date(i.dueDate) < now);
    const status = balance <= 0 ? "Cleared" : hasOverdue ? "Overdue" : "Pending";
    return {
      id: parent.id,
      parentName: `${parent.firstName} ${parent.lastName}`.trim(),
      phone: parent.phonePrimary,
      linkedStudents,
      responsibility: linkedStudents.some(s => s.responsible) ? (linkedStudents.some(s => s.isSponsor) ? "Pays fees" : "Shared (no payer set)") : "No",
      balance,
      lastStatement: invoices.length ? new Date(invoices[0].issueDate).toLocaleDateString("en-KE") : "No invoices",
      status,
      invoices,
    };
  });

  // Count each invoice once, even when several parents share it.
  const seen = new Set<string>();
  let totalOutstanding = 0;
  data.forEach(d => d.invoices.forEach((i: any) => {
    if (seen.has(i.id)) return;
    seen.add(i.id);
    totalOutstanding += Math.max(0, i.balanceDue);
  }));

  return (
    <FinanceClient
      data={data as any}
      kpis={{
        totalOutstanding,
        clearedAccounts: data.filter(d => d.status === "Cleared").length,
        pendingAccounts: data.filter(d => d.status === "Pending").length,
        overdueAccounts: data.filter(d => d.status === "Overdue").length,
      }}
    />
  );
}
