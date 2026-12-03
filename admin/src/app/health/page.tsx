"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi } from "@/lib/apiClient";

export default function AdminHealthPage() {
  const healthQuery = useQuery({
    queryKey: ["admin-health"],
    queryFn: () => AdminApi.getHealth(),
  });

  return (
    <AdminShell
      title="System Health Monitoring"
      breadcrumb={[{ label: "System Health" }]}
    >
      {() => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Non-intrusive passive health evaluation without invoking paid external provider requests or exposing infrastructure secrets.
            </p>
            <button
              type="button"
              onClick={() => healthQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F3D56] hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Status
            </button>
          </div>

          {healthQuery.isLoading ? (
            <LoadingState message="Checking service health..." />
          ) : healthQuery.isError || !healthQuery.data ? (
            <ErrorState
              message={(healthQuery.error as Error)?.message || "Health check failed."}
              onRetry={() => healthQuery.refetch()}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {healthQuery.data.map((svc) => (
                <div key={svc.serviceKey} className="card-surface p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-[#17212A]">
                        {svc.displayName}
                      </h2>
                      <p className="font-mono text-[11px] text-slate-400">
                        {svc.serviceKey}
                      </p>
                    </div>
                    <StatusBadge label={svc.status} />
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    {svc.sanitizedDetail}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                    <span>
                      Latency: {svc.latencyMs !== null ? `${svc.latencyMs} ms` : "—"}
                    </span>
                    <span>
                      Last OK:{" "}
                      {svc.lastSuccessfulCheckAt
                        ? new Date(svc.lastSuccessfulCheckAt).toLocaleTimeString()
                        : "Unavailable"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </AdminShell>
  );
}
