import { redirect } from "next/navigation";

// HR & Payroll has no overview page yet; the menu's parent link opens the staff directory.
export default function HumanResourcesPage() {
  redirect("/dashboard/human-resources/employees/directory");
}
