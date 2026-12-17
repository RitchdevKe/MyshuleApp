import { getMatrixData } from "@/app/actions/rolesAndPermissions";
import MatrixClient from "./MatrixClient";

export default async function PermissionMatrixPage({ searchParams }: { searchParams: Promise<{ roleId?: string }> }) {
  const { roleId } = await searchParams;
  const data = await getMatrixData(roleId);

  if (data.roles.length === 0) {
    return (
      <div className="p-8 bg-white/80 border border-slate-200/80 rounded-3xl shadow-sm text-slate-500">
        No roles yet. Create one under Roles first.
      </div>
    );
  }

  const selected = data.roles.find((r) => r.id === data.selectedRoleId)!;

  return (
    <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden p-6 min-h-[500px]">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-slate-800">Permission Configuration Matrix</h2>
        <p className="text-slate-500 text-sm mt-1">Choose a role, then tick what it may do. Changes save immediately.</p>
      </div>

      <div className="flex gap-3 mb-8 overflow-x-auto pb-2">
        {data.roles.map((role) => (
          <a
            key={role.id}
            href={`/dashboard/administration/roles/matrix?roleId=${role.id}`}
            className={
              "px-4 py-2 rounded-xl font-bold text-sm transition-all whitespace-nowrap " +
              (role.id === selected.id ? "bg-orange-500 text-white shadow-sm" : "bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100")
            }
          >
            {role.name}
            {role.isSystem ? " (system)" : ""}
          </a>
        ))}
      </div>

      <MatrixClient
        key={selected.id}
        roleId={selected.id}
        roleName={selected.name}
        readOnly={selected.isSystem}
        modules={data.modules}
        initialGranted={data.granted}
      />
    </div>
  );
}
