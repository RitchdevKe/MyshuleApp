import React from "react";
import { getActor } from "@/lib/ownership";
import { loadBudgets, DEPARTMENTS } from "../_lib/budgets";
import DepartmentBudgetsClient from "./DepartmentBudgetsClient";

export const dynamic = "force-dynamic";

export default async function DepartmentBudgetsPage() {
  const actor = await getActor();
  const budgets = await loadBudgets(actor.tenantId);
  return <DepartmentBudgetsClient budgets={budgets} departments={[...DEPARTMENTS]} />;
}
