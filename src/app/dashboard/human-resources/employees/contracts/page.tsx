import ContractsClient from "./ContractsClient";
import { getContracts } from "@/app/actions/hr/employees";

export default async function ContractsPage() {
  const staff = await getContracts();
  return <ContractsClient initialStaff={staff} />;
}
