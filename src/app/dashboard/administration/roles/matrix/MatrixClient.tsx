"use client";

import { useState } from "react";
import { CheckCircle2, Circle, Lock } from "lucide-react";
import { setRolePermission } from "@/app/actions/rolesAndPermissions";

type Module = { id: string; name: string; permissions: { id: string; actionName: string }[] };

export default function MatrixClient({
  roleId,
  roleName,
  readOnly,
  modules,
  initialGranted,
}: {
  roleId: string;
  roleName: string;
  readOnly: boolean;
  modules: Module[];
  initialGranted: string[];
}) {
  const [granted, setGranted] = useState<Set<string>>(new Set(initialGranted));
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const toggle = async (permissionId: string, label: string) => {
    if (readOnly || saving) return;
    const next = !granted.has(permissionId);
    setSaving(permissionId);
    setNotice(null);
    const res = await setRolePermission(roleId, permissionId, next);
    setSaving(null);
    if (!res.success) return setNotice({ ok: false, text: res.error || "Could not save." });
    setGranted((g) => {
      const s = new Set(g);
      if (next) s.add(permissionId);
      else s.delete(permissionId);
      return s;
    });
    setNotice({ ok: true, text: `${next ? "Granted" : "Removed"} ${label} ${next ? "to" : "from"} ${roleName}.` });
  };

  return (
    <div>
      {readOnly && (
        <div className="mb-4 px-4 py-3 rounded-xl text-sm bg-slate-50 text-slate-600 flex items-center gap-2">
          <Lock className="w-4 h-4" /> {roleName} is a system role shared by every school; its permissions are read-only here.
        </div>
      )}
      {notice && (
        <div className={`mb-4 px-4 py-3 rounded-xl text-sm font-medium ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{notice.text}</div>
      )}
      {modules.length === 0 && <div className="p-8 text-center text-slate-500">No modules or permissions are defined yet.</div>}
      <div className="space-y-6">
        {modules.map((m) => (
          <div key={m.id} className="border border-slate-100 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 font-bold text-slate-700 text-sm">{m.name}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 p-4">
              {m.permissions.map((p) => {
                const on = granted.has(p.id);
                const label = p.actionName.replace(/_/g, " ").toLowerCase();
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-perm={p.actionName}
                    disabled={readOnly || saving !== null}
                    onClick={() => toggle(p.id, label)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-left border transition-colors disabled:cursor-not-allowed ${
                      on ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    } ${saving === p.id ? "opacity-50" : ""}`}
                  >
                    {on ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Circle className="w-4 h-4 text-slate-300" />}
                    <span className="capitalize">{saving === p.id ? "Saving..." : label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
