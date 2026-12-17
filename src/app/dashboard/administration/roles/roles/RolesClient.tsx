"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { Shield, Plus, Edit2, Trash2, ShieldAlert, Lock } from "lucide-react";
import { createSchoolRole, deleteSchoolRole, renameSchoolRole } from "@/app/actions/rolesAndPermissions";

type RoleRow = { id: string; name: string; isSystem: boolean; userCount: number; permissionCount: number };

export default function RolesClient({ initialRoles }: { initialRoles: RoleRow[] }) {
  const [roles, setRoles] = useState<RoleRow[]>(initialRoles);
  const [isPending, startTransition] = useTransition();
  const [showModal, setShowModal] = useState(false);
  const [roleName, setRoleName] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [editRole, setEditRole] = useState<{ id: string; name: string } | null>(null);

  const sortByName = (list: RoleRow[]) => [...list].sort((a, b) => a.name.localeCompare(b.name));

  const handleCreate = () => {
    setFormError("");
    if (roleName.trim().length < 2) return setFormError("Role name must be at least 2 characters.");
    startTransition(async () => {
      const res = await createSchoolRole(roleName);
      if (!res.success || !res.role) return setFormError(res.error || "Could not create the role.");
      setRoles((r) => sortByName([...r, { ...res.role!, isSystem: false, userCount: 0, permissionCount: 0 }]));
      setShowModal(false);
      setRoleName("");
      setNotice({ ok: true, text: `Role "${res.role.name}" created. Set its permissions in the Permission Matrix.` });
    });
  };

  const handleEdit = () => {
    if (!editRole) return;
    setFormError("");
    if (editRole.name.trim().length < 2) return setFormError("Role name must be at least 2 characters.");
    startTransition(async () => {
      const res = await renameSchoolRole(editRole.id, editRole.name);
      if (!res.success) return setFormError(res.error || "Could not rename the role.");
      setRoles((r) => sortByName(r.map((x) => (x.id === editRole.id ? { ...x, name: editRole.name.trim() } : x))));
      setEditRole(null);
      setNotice({ ok: true, text: "Role renamed." });
    });
  };

  const handleDelete = (role: RoleRow) => {
    if (!window.confirm(`Delete the role "${role.name}"? This cannot be undone.`)) return;
    startTransition(async () => {
      const res = await deleteSchoolRole(role.id);
      if (!res.success) return setNotice({ ok: false, text: res.error || "Could not delete the role." });
      setRoles((r) => r.filter((x) => x.id !== role.id));
      setNotice({ ok: true, text: `Role "${role.name}" deleted.` });
    });
  };

  return (
    <div className="bg-white/80 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden p-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-black text-slate-800">Roles</h2>
        <button onClick={() => { setFormError(""); setShowModal(true); }} className="flex items-center gap-2 bg-primary-900 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-primary-800 transition-colors">
          <Plus className="w-4 h-4" /> Add Role
        </button>
      </div>

      {notice && (
        <div className={`mb-4 px-4 py-3 rounded-xl text-sm font-medium ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{notice.text}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 space-y-4 transition-opacity ${isPending ? "opacity-50 pointer-events-none" : ""}`}>
          {roles.map((role) => (
            <div key={role.id} className="bg-white border border-slate-200/60 rounded-2xl p-4 flex items-center justify-between hover:shadow-sm transition-shadow">
              <div className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${role.isSystem ? "bg-primary-50 text-primary-600" : "bg-emerald-50 text-emerald-600"}`}>
                  {role.isSystem ? <Lock className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
                </div>
                <div>
                  <div className="font-bold text-slate-800 flex items-center gap-2">
                    {role.name}
                    <span className={`px-2 py-0.5 text-[10px] font-black uppercase tracking-wider rounded ${role.isSystem ? "bg-primary-100 text-primary-700" : "bg-emerald-100 text-emerald-700"}`}>
                      {role.isSystem ? "System role" : "School role"}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-500 mt-1">
                    {role.userCount} user{role.userCount === 1 ? "" : "s"} · {role.permissionCount} permission{role.permissionCount === 1 ? "" : "s"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link href={`/dashboard/administration/roles/matrix?roleId=${role.id}`} className="px-3 py-1.5 text-xs font-bold text-primary-700 hover:bg-primary-50 rounded-lg">Permissions</Link>
                {!role.isSystem && (
                  <>
                    <button title="Rename" onClick={() => { setFormError(""); setEditRole({ id: role.id, name: role.name }); }} className="p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 rounded-lg transition-colors">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button title="Delete" onClick={() => handleDelete(role)} className="p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 rounded-lg transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
          {roles.length === 0 && (
            <div className="p-8 text-center text-slate-500 font-medium border border-dashed border-slate-300 rounded-2xl">No roles yet. Add one to get started.</div>
          )}
        </div>

        <div className="lg:col-span-1 bg-primary-900 rounded-2xl p-6 text-white shadow-lg h-fit border border-primary-800">
          <h3 className="text-sm font-black text-primary-200 uppercase tracking-wider mb-4 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-secondary-500" /> How roles work
          </h3>
          <p className="text-xs text-primary-100 leading-relaxed">
            System roles are shared by every school and cannot be changed here. Create a school role, give it permissions in the
            Permission Matrix, then assign it to users under Administration &gt; Users. A role cannot be deleted while users or invitations use it.
          </p>
        </div>
      </div>

      {(showModal || editRole) && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-6 border-b border-slate-100 bg-slate-50/50">
              <h3 className="text-lg font-black text-slate-800">{editRole ? "Rename Role" : "Create New Role"}</h3>
            </div>
            <div className="p-6">
              <label className="block text-sm font-bold text-slate-700 mb-2">Role Name</label>
              <input
                type="text"
                value={editRole ? editRole.name : roleName}
                onChange={(e) => (editRole ? setEditRole({ ...editRole, name: e.target.value }) : setRoleName(e.target.value))}
                placeholder="e.g. Librarian"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:border-primary-500 focus:bg-white"
              />
              {formError && <p className="mt-2 text-xs font-medium text-rose-600">{formError}</p>}
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3 justify-end">
              <button onClick={() => { setShowModal(false); setEditRole(null); }} className="px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl">Cancel</button>
              <button onClick={editRole ? handleEdit : handleCreate} disabled={isPending} className="px-5 py-2.5 text-sm font-bold text-white bg-primary-900 hover:bg-primary-800 rounded-xl shadow-sm disabled:opacity-50">
                {isPending ? "Saving..." : editRole ? "Update Role" : "Save Role"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
