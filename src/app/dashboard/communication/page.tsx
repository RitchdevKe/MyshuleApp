import { redirect } from "next/navigation";

// Communication has no overview page; the menu's parent link opens the messaging hub.
export default function CommunicationPage() {
  redirect("/dashboard/communication/hub");
}
