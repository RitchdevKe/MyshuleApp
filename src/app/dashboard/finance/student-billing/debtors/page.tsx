import { redirect } from "next/navigation";

// Old Student Billing page (mock data only). Its working equivalent lives in /dashboard/finance/collections/debt-collection.
export default function Page() {
  redirect("/dashboard/finance/collections/debt-collection");
}
