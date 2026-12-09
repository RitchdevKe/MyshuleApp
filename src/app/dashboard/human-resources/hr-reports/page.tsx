import { redirect } from "next/navigation";

// Legacy placeholder route: HR reports live under /dashboard/human-resources/reports.
export default function HrReportsPage() {
  redirect("/dashboard/human-resources/reports/headcount");
}
