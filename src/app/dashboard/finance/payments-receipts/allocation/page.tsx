import { redirect } from "next/navigation";

// Old Payments & Receipts workspace (mock data only). Its features live in Finance > Collections > Payment Allocation.
export default function Page() {
  redirect("/dashboard/finance/collections/payment-allocation");
}
