import { redirect } from "next/navigation";

// Old Student Billing page (mock data only). Its working equivalent lives in /dashboard/finance/fees-billing/fee-structures.
export default function Page() {
  redirect("/dashboard/finance/fees-billing/fee-structures");
}
