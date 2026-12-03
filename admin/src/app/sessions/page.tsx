"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminShell } from "@/components/AdminShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, setStoredAdminToken } from "@/lib/apiClient";
import type { AdminSessionDTO } from "@/lib/types";

export default function AdminSessionsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ["admin-sessions"],
    queryFn: () => AdminApi.listSessions(),
  });

  const revokeMutation = useMutation({
    mutationFn: (sessionId: string) => AdminApi.revokeSession(sessionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-sessions"] });
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: () => AdminApi.logoutAll(),
    onSuccess: () => {
      setStoredAdminToken(null);
      queryClient.clear();
      router.replace("/login");
    },
  });

  const columns: DataColumn<AdminSessionDTO>[] = [
    {
      key: "device",
      header: "Session",
      render: (row) => (
        <div>
          <p className="font-medium text-[#17212A]">{row.deviceLabel}</p>
          <p className="font-mono text-xs text-slate-500">{row.sessionId}</p>
        </div>
      ),
    },
    {
      key: "ip",
      header: "IP Address",
      render: (row) => (
        <span className="font-mono text-xs text-slate-600">
          {row.ipAddress || "Unavailable"}
        </span>
      ),
    },
    {
      key: "mfa",
      header: "MFA",
      render: (row) => (
        <StatusBadge
          label={row.mfaVerified ? "verified" : "pending"}
          tone={row.mfaVerified ? "teal" : "amber"}
        />
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          {row.isCurrent && <StatusBadge label="current" tone="primary" />}
          <StatusBadge
            label={row.isRevoked ? "revoked" : "active"}
            tone={row.isRevoked ? "red" : "green"}
          />
        </div>
      ),
    },
    {
      key: "expires",
      header: "Expires",
      render: (row) => (
        <span className="text-xs text-slate-500">
          {new Date(row.expiresAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      className: "text-right",
      render: (row) =>
        !row.isRevoked ? (
          <button
            type="button"
            disabled={revokeMutation.isPending}
            onClick={() => revokeMutation.mutate(row.sessionId)}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            Revoke
          </button>
        ) : null,
    },
  ];

  return (
    <AdminShell
      title="Administrator Sessions"
      breadcrumb={[{ label: "Sessions" }]}
    >
      {() => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Review active MFA-verified sessions and revoke compromised browsers immediately.
            </p>
            <button
              type="button"
              onClick={() => setConfirmLogoutAll(true)}
              className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Revoke All Sessions
            </button>
          </div>

          {sessionsQuery.isLoading ? (
            <LoadingState message="Loading active sessions..." />
          ) : sessionsQuery.isError ? (
            <ErrorState
              message={(sessionsQuery.error as Error).message}
              onRetry={() => sessionsQuery.refetch()}
            />
          ) : (
            <DataTable
              columns={columns}
              rows={sessionsQuery.data ?? []}
              rowKey={(r) => r.sessionId}
              emptyMessage="No administrator sessions recorded."
            />
          )}

          <ConfirmDialog
            open={confirmLogoutAll}
            title="Revoke All Admin Sessions?"
            description="Every active administrator browser session for your account will be invalidated immediately, including this session."
            confirmLabel="Revoke All Sessions"
            danger
            isSubmitting={logoutAllMutation.isPending}
            onCancel={() => setConfirmLogoutAll(false)}
            onConfirm={async () => {
              await logoutAllMutation.mutateAsync();
            }}
          />
        </div>
      )}
    </AdminShell>
  );
}
