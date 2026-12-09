import { redirect } from "next/navigation";

// Old Payments & Receipts workspace (mock data only). Its features live in Finance > Collections > Payments & Receipts (receipt view/print).
export default function Page() {
  redirect("/dashboard/finance/collections/payments-receipts");
}
