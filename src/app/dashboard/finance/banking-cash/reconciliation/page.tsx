import { redirect } from "next/navigation";

/** Old placeholder route; the working page lives under its tab. */
export default function Page() {
  redirect("/dashboard/finance/banking-cash/bank-reconciliation");
}
