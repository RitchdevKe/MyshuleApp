import DocumentsClient from "./DocumentsClient";
import { getStaffDocuments } from "@/app/actions/hr/employees";

export default async function DocumentsPage() {
  const docs = await getStaffDocuments();
  return <DocumentsClient docs={docs} />;
}
