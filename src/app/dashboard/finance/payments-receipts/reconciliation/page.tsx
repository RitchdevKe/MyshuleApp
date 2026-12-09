import { redirect } from "next/navigation";

// Old Payments & Receipts workspace (mock data only). Its features live in Finance > Banking & Cash > Bank Reconciliation.
export default function Page() {
  redirect("/dashboard/finance/banking-cash/bank-reconciliation");
}
