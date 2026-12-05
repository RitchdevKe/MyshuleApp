import { getAllUsers, getUserOverviewStats, getAssignableRoles } from "@/app/actions/userManagement";
import { getBranches } from "@/app/actions/classes";
import UsersClient from "./UsersClient";

export default async function UsersPage() {
  const users = await getAllUsers();
  const stats = await getUserOverviewStats();
  const roles = await getAssignableRoles();
  const branches = await getBranches();

  return (
    <UsersClient 
      initialUsers={users}
      stats={stats}
      roles={roles}
      branches={branches}
    />
  );
}