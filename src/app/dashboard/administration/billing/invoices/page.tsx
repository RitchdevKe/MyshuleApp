import React from "react";
import InvoicesClient from "./InvoicesClient";
import { getInvoices } from "@/app/actions/billing";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export default async function InvoicesPage() {
  const tenantId = await requireTenantId();
  const invoices = await getInvoices();
  const students = await prisma.student.findMany({
    where: { tenantId },
    select: { id: true, firstName: true, lastName: true },
  });
  const terms = await prisma.academicTerm.findMany({
    where: { tenantId },
    select: { id: true, name: true },
  });

  return <InvoicesClient invoices={invoices} students={students} terms={terms} />;
}
