"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/AdminShell";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi } from "@/lib/apiClient";
import type { AdminAuditLogDTO } from "@/lib/types";

export default function AdminAuditLogsPage() {
  const [action, setAction] = useState("");
  const [resourceType, setResourceType] = useState("");
  const [page, setPage] = useState(1);

  const logsQuery = useQuery({
    queryKey: ["admin-audit-logs", action, resourceType, page],
    queryFn: () =>
      AdminApi.listAuditLogs({
        action: action || undefined,
        resourceType: resourceType || undefined,
        page,
        limit: 30,
      }),
  });

  const cols: DataColumn<AdminAuditLogDTO>[] = [
    {
      key: "time",
      header: "Timestamp",
      render: (l) => (
        <span className="font-mono text-xs text-slate-500">
          {new Date(l.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      render: (l) => (
        <div>
          <p className="text-xs font-semibold text-[#17212A]">{l.adminEmail}</p>
          <p className="font-mono text-[11px] text-slate-400">{l.adminId}</p>
        </div>
      ),
    },
    {
      key: "action",
      header: "Action & Resource",
      render: (l) => (
        <div>
          <p className="font-mono text-xs font-medium text-[#0F3D56]">
            {l.action}
          </p>
          <p className="text-xs text-slate-500">
            {l.resourceType} {l.resourceId ? `(${l.resourceId})` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      render: (l) => (
        <span className="text-xs text-slate-600">{l.reason || "—"}</span>
      ),
    },
    {
      key: "outcome",
      header: "Outcome",
      render: (l) => (
        <StatusBadge
          label={l.outcome}
          tone={l.outcome === "success" ? "green" : "red"}
        />
      ),
    },
  ];

  return (
    <AdminShell
      title="Immutable Administrative Audit Trail"
      breadcrumb={[{ label: "Audit Logs" }]}
    >
      {() => (
        <div className="space-y-4">
          <div className="card-surface flex flex-wrap items-center gap-3 p-4">
            <input
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by action (e.g. admin.user.suspend)..."
              className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={resourceType}
              onChange={(e) => {
                setResourceType(e.target.value);
                setPage(1);
              }}
              placeholder="Resource type (e.g. user, destination)..."
              className="min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {logsQuery.isLoading ? (
            <LoadingState message="Loading append-only audit logs..." />
          ) : logsQuery.isError ? (
            <ErrorState
              message={(logsQuery.error as Error).message}
              onRetry={() => logsQuery.refetch()}
            />
          ) : (
            <DataTable
              columns={cols}
              rows={logsQuery.data?.items ?? []}
              rowKey={(l) => l.auditId}
              page={page}
              limit={30}
              total={logsQuery.data?.total ?? 0}
              onPageChange={setPage}
              emptyMessage="No audit entries recorded for these filters."
            />
          )}
        </div>
      )}
    </AdminShell>
  );
}
