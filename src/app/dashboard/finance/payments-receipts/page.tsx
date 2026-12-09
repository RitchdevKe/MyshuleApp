import { redirect } from "next/navigation";

// Old Payments & Receipts workspace (mock data only). Its features live in Finance > Collections.
export default function Page() {
  redirect("/dashboard/finance/collections/payments-receipts");
}
