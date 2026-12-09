import { redirect } from "next/navigation";

/** /dashboard/finance has no page of its own; the sidebar and command palette land on the overview. */
export default function FinanceIndexPage() {
  redirect("/dashboard/finance/overview");
}
