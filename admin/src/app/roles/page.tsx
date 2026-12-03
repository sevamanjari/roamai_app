"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, UserPlus } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, AdminApiError, hasPermission } from "@/lib/apiClient";
import type { AdminAccountDTO, AdminRoleSlug } from "@/lib/types";

export default function AdminRolesPage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<AdminRoleSlug>("operations_manager");

  const rolesQuery = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () => AdminApi.listRoles(),
  });

  const accountsQuery = useQuery({
    queryKey: ["admin-accounts"],
    queryFn: () => AdminApi.listAdminAccounts(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      AdminApi.createAdminAccount({
        email: newEmail.trim(),
        name: newName.trim(),
        password: newPassword,
        roleSlug: newRole,
        extraPermissions: [],
      }),
    onSuccess: (created) => {
      setNewEmail("");
      setNewName("");
      setNewPassword("");
      setNotice(`Admin account created for ${created.email} (${created.roleSlug}).`);
      queryClient.invalidateQueries({ queryKey: ["admin-accounts"] });
    },
    onError: (err) =>
      setNotice(err instanceof AdminApiError ? err.message : "Failed to create admin."),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (acc: AdminAccountDTO) =>
      AdminApi.updateAdminAccount(acc.adminId, {
        roleSlug: acc.roleSlug,
        isActive: !acc.isActive,
        reason: acc.isActive
          ? "Deactivated administrator account"
          : "Reactivated administrator account",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-accounts"] });
    },
    onError: (err) =>
      setNotice(err instanceof AdminApiError ? err.message : "Update failed."),
  });

  return (
    <AdminShell
      title="RBAC & Administrator Accounts"
      breadcrumb={[{ label: "Roles & Admins" }]}
    >
      {({ admin }) => {
        const canManage = hasPermission(admin, "admin:roles:manage");

        const accountCols: DataColumn<AdminAccountDTO>[] = [
          {
            key: "name",
            header: "Administrator",
            render: (a) => (
              <div>
                <p className="font-semibold text-[#17212A]">{a.name}</p>
                <p className="text-xs text-slate-500">{a.email}</p>
              </div>
            ),
          },
          {
            key: "role",
            header: "Role",
            render: (a) => <StatusBadge label={a.roleSlug} />,
          },
          {
            key: "mfa",
            header: "MFA / State",
            render: (a) => (
              <div className="flex gap-1">
                <StatusBadge
                  label={a.mfaEnabled ? "mfa_enrolled" : "mfa_pending"}
                  tone={a.mfaEnabled ? "teal" : "amber"}
                />
                <StatusBadge
                  label={a.isActive ? "active" : "inactive"}
                  tone={a.isActive ? "green" : "red"}
                />
              </div>
            ),
          },
          {
            key: "perms",
            header: "Permissions",
            render: (a) => (
              <span className="text-xs text-slate-600">
                {a.effectivePermissions.length} granted
              </span>
            ),
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            render: (a) =>
              canManage ? (
                <button
                  type="button"
                  onClick={() => toggleActiveMutation.mutate(a)}
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {a.isActive ? "Deactivate" : "Reactivate"}
                </button>
              ) : null,
          },
        ];

        return (
          <div className="space-y-6">
            {notice && (
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-[#0F3D56]">
                {notice}
              </div>
            )}

            {canManage && (
              <div className="card-surface p-5">
                <div className="mb-3 flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-[#0D9488]" />
                  <h2 className="text-sm font-semibold text-[#17212A]">
                    Provision Internal Administrator
                  </h2>
                </div>
                <p className="mb-3 text-xs text-slate-500">
                  Privilege escalation is blocked server-side; the last active Super Admin is protected from demotion or removal.
                </p>
                <div className="grid gap-3 sm:grid-cols-4">
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Full name"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="admin@company.com"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Password (min 10 chars)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as AdminRoleSlug)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="super_admin">super_admin</option>
                    <option value="operations_manager">operations_manager</option>
                    <option value="content_manager">content_manager</option>
                    <option value="support_executive">support_executive</option>
                    <option value="readonly_analyst">readonly_analyst</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={createMutation.isPending}
                  onClick={() => createMutation.mutate()}
                  className="mt-3 rounded-lg bg-[#0F3D56] px-4 py-2 text-xs font-semibold text-white"
                >
                  Create Administrator
                </button>
              </div>
            )}

            {accountsQuery.isLoading ? (
              <LoadingState message="Loading admin accounts..." />
            ) : accountsQuery.isError ? (
              <ErrorState
                message={(accountsQuery.error as Error).message}
                onRetry={() => accountsQuery.refetch()}
              />
            ) : (
              <DataTable
                columns={accountCols}
                rows={accountsQuery.data ?? []}
                rowKey={(a) => a.adminId}
              />
            )}

            <div className="card-surface p-5">
              <div className="mb-3 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#0F3D56]" />
                <h2 className="text-sm font-semibold text-[#17212A]">
                  Role Permission Matrix
                </h2>
              </div>
              <div className="space-y-3">
                {(rolesQuery.data?.roles ?? []).map((r) => (
                  <div
                    key={r.roleSlug}
                    className="rounded-xl border border-slate-200 p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#17212A]">
                        {r.displayName}
                      </span>
                      <StatusBadge label={r.roleSlug} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {r.description}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {r.permissions.map((p) => (
                        <span
                          key={p}
                          className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      }}
    </AdminShell>
  );
}
