import { getActor } from "@/lib/ownership";
import { loadBudgets } from "../_lib/budgets";
import ScenarioClient from "./client";

export const dynamic = "force-dynamic";

export default async function ScenarioPlanningPage() {
  const actor = await getActor();
  const budgets = await loadBudgets(actor.tenantId);
  return <ScenarioClient budgets={budgets} />;
}
