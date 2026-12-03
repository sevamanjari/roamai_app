"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Search } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, AdminApiError, hasPermission } from "@/lib/apiClient";
import type {
  AdminBackgroundJobDTO,
  AdminTripOperationRowDTO,
} from "@/lib/types";

export default function AdminTripsAndJobsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"trips" | "jobs">("trips");
  const [search, setSearch] = useState("");
  const [genStatus, setGenStatus] = useState("");
  const [jobType, setJobType] = useState("");
  const [jobStatus, setJobStatus] = useState("");
  const [page, setPage] = useState(1);
  const [retryJobId, setRetryJobId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const tripsQuery = useQuery({
    queryKey: ["admin-trips", search, genStatus, page],
    queryFn: () =>
      AdminApi.listTrips({
        search: search || undefined,
        generationStatus: genStatus || undefined,
        page,
        limit: 25,
      }),
    enabled: tab === "trips",
  });

  const jobsQuery = useQuery({
    queryKey: ["admin-jobs", jobType, jobStatus, page],
    queryFn: () =>
      AdminApi.listJobs({
        jobType: jobType || undefined,
        status: jobStatus || undefined,
        page,
        limit: 25,
      }),
    enabled: tab === "jobs",
  });

  const retryMutation = useMutation({
    mutationFn: (jobId: string) => AdminApi.retryJob(jobId),
    onSuccess: () => {
      setRetryJobId(null);
      setNotice("Eligible failed job queued for retry.");
      queryClient.invalidateQueries({ queryKey: ["admin-trips"] });
      queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
    },
    onError: (err) => {
      setRetryJobId(null);
      setNotice(
        err instanceof AdminApiError ? err.message : "Failed to retry job."
      );
    },
  });

  return (
    <AdminShell
      title="Trip Operations & Background Jobs"
      breadcrumb={[{ label: "Trips & Jobs" }]}
    >
      {({ admin }) => {
        const canRetry =
          hasPermission(admin, "admin:jobs:retry") ||
          hasPermission(admin, "admin:trips:retry");

        const tripCols: DataColumn<AdminTripOperationRowDTO>[] = [
          {
            key: "trip",
            header: "Trip / Job",
            render: (r) => (
              <div>
                <p className="font-semibold text-[#17212A]">{r.title}</p>
                <p className="font-mono text-[11px] text-slate-500">
                  trip: {r.tripId ?? "—"} · job: {r.jobId ?? "—"} · user:{" "}
                  {r.userId}
                </p>
                {r.sanitizedError && (
                  <p className="mt-1 text-xs text-rose-600">
                    Error: {r.sanitizedError}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: "status",
            header: "Generation / Lifecycle",
            render: (r) => (
              <div className="flex flex-wrap gap-1">
                <StatusBadge label={r.generationStatus} />
                {r.lifecycleStatus && (
                  <StatusBadge label={r.lifecycleStatus} tone="teal" />
                )}
              </div>
            ),
          },
          {
            key: "model",
            header: "Model & Latency",
            render: (r) => (
              <div className="text-xs">
                <p className="font-medium text-[#7C3AED]">{r.providerModel}</p>
                <p className="text-slate-500">
                  {r.durationDays}d ·{" "}
                  {r.latencyMs !== null ? `${r.latencyMs} ms` : "—"}
                </p>
              </div>
            ),
          },
          {
            key: "tokens",
            header: "Tokens & Est. Cost",
            render: (r) => (
              <div className="text-xs text-slate-600">
                <p>
                  {r.inputTokens !== null
                    ? `${r.inputTokens.toLocaleString()} in / ${r.outputTokens?.toLocaleString()} out`
                    : "Unavailable"}
                </p>
                <p className="font-medium text-[#17212A]">
                  {r.estimatedCostUsd !== null
                    ? `$${r.estimatedCostUsd.toFixed(5)}`
                    : "—"}
                </p>
              </div>
            ),
          },
          {
            key: "action",
            header: "",
            className: "text-right",
            render: (r) =>
              canRetry && r.jobId && r.generationStatus === "failed" && r.retryable ? (
                <button
                  type="button"
                  onClick={() => setRetryJobId(r.jobId)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#0F3D56] px-2.5 py-1 text-xs font-medium text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry Job
                </button>
              ) : null,
          },
        ];

        const jobCols: DataColumn<AdminBackgroundJobDTO>[] = [
          {
            key: "id",
            header: "Job",
            render: (j) => (
              <div>
                <p className="font-mono text-xs font-semibold text-[#0F3D56]">
                  {j.jobId}
                </p>
                <p className="text-xs text-slate-500">
                  user: {j.userId} · {j.stageLabel}
                </p>
                {j.sanitizedError && (
                  <p className="mt-1 text-xs text-rose-600">{j.sanitizedError}</p>
                )}
              </div>
            ),
          },
          {
            key: "type",
            header: "Type",
            render: (j) => <StatusBadge label={j.jobType} tone="primary" />,
          },
          {
            key: "status",
            header: "Status",
            render: (j) => <StatusBadge label={j.status} />,
          },
          {
            key: "attempts",
            header: "Attempts",
            render: (j) => (
              <span className="text-xs text-slate-600">
                {j.attempt} / {j.maxAttempts}
              </span>
            ),
          },
          {
            key: "updated",
            header: "Updated",
            render: (j) => (
              <span className="text-xs text-slate-500">
                {new Date(j.updatedAt).toLocaleString()}
              </span>
            ),
          },
          {
            key: "action",
            header: "",
            className: "text-right",
            render: (j) =>
              canRetry &&
              j.jobType === "itinerary_generation" &&
              j.status === "failed" &&
              j.retryable ? (
                <button
                  type="button"
                  onClick={() => setRetryJobId(j.jobId)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#0F3D56] px-2.5 py-1 text-xs font-medium text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry
                </button>
              ) : null,
          },
        ];

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab("trips");
                    setPage(1);
                  }}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                    tab === "trips"
                      ? "bg-[#0F3D56] text-white"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  Trip Operations
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab("jobs");
                    setPage(1);
                  }}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                    tab === "jobs"
                      ? "bg-[#0F3D56] text-white"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  Background Jobs
                </button>
              </div>

              <p className="text-xs text-slate-500">
                Read-only operational telemetry; private user itineraries cannot be silently edited.
              </p>
            </div>

            {notice && (
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-[#0F3D56]">
                {notice}
              </div>
            )}

            {tab === "trips" ? (
              <>
                <div className="card-surface flex flex-wrap gap-3 p-4">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search tripId, jobId, userId, or title..."
                      className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                  <select
                    value={genStatus}
                    onChange={(e) => {
                      setGenStatus(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                  >
                    <option value="">All Generation States</option>
                    <option value="queued">Queued</option>
                    <option value="generating">Generating</option>
                    <option value="validating">Validating</option>
                    <option value="completed">Completed</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>

                {tripsQuery.isLoading ? (
                  <LoadingState message="Loading trip generation telemetry..." />
                ) : tripsQuery.isError ? (
                  <ErrorState
                    message={(tripsQuery.error as Error).message}
                    onRetry={() => tripsQuery.refetch()}
                  />
                ) : (
                  <DataTable
                    columns={tripCols}
                    rows={tripsQuery.data?.items ?? []}
                    rowKey={(r) => r.jobId ?? r.tripId ?? r.createdAt}
                    page={page}
                    limit={25}
                    total={tripsQuery.data?.total ?? 0}
                    onPageChange={setPage}
                  />
                )}
              </>
            ) : (
              <>
                <div className="card-surface flex flex-wrap gap-3 p-4">
                  <select
                    value={jobType}
                    onChange={(e) => {
                      setJobType(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                  >
                    <option value="">All Job Types</option>
                    <option value="itinerary_generation">
                      Itinerary Generation
                    </option>
                    <option value="data_export">Data Export</option>
                    <option value="account_deletion">Account Deletion</option>
                  </select>
                  <select
                    value={jobStatus}
                    onChange={(e) => {
                      setJobStatus(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                  >
                    <option value="">All Statuses</option>
                    <option value="queued">Queued</option>
                    <option value="running">Running</option>
                    <option value="completed">Completed</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>

                {jobsQuery.isLoading ? (
                  <LoadingState message="Loading background jobs..." />
                ) : jobsQuery.isError ? (
                  <ErrorState
                    message={(jobsQuery.error as Error).message}
                    onRetry={() => jobsQuery.refetch()}
                  />
                ) : (
                  <DataTable
                    columns={jobCols}
                    rows={jobsQuery.data?.items ?? []}
                    rowKey={(j) => `${j.jobType}-${j.jobId}`}
                    page={page}
                    limit={25}
                    total={jobsQuery.data?.total ?? 0}
                    onPageChange={setPage}
                  />
                )}
              </>
            )}

            <ConfirmDialog
              open={Boolean(retryJobId)}
              title="Retry Failed Generation Job?"
              description={`Re-queue generation job ${retryJobId} using the existing idempotent worker lease flow?`}
              confirmLabel="Re-queue Job"
              isSubmitting={retryMutation.isPending}
              onCancel={() => setRetryJobId(null)}
              onConfirm={async () => {
                if (retryJobId) await retryMutation.mutateAsync(retryJobId);
              }}
            />
          </div>
        );
      }}
    </AdminShell>
  );
}
