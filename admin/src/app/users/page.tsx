"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, SlidersHorizontal, UserCheck, UserX, X } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, AdminApiError, hasPermission } from "@/lib/apiClient";
import type { AdminUserSummaryDTO } from "@/lib/types";

export default function AdminUsersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [verificationStatus, setVerificationStatus] = useState("all");
  const [accountStatus, setAccountStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const [actionTarget, setActionTarget] = useState<{
    mode: "suspend" | "restore";
    user: AdminUserSummaryDTO;
  } | null>(null);
  const [limitsTarget, setLimitsTarget] = useState<AdminUserSummaryDTO | null>(
    null
  );
  const [genLimitInput, setGenLimitInput] = useState("");
  const [asstLimitInput, setAsstLimitInput] = useState("");
  const [limitsReason, setLimitsReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: [
      "admin-users",
      search,
      verificationStatus,
      accountStatus,
      page,
    ],
    queryFn: () =>
      AdminApi.listUsers({
        search: search || undefined,
        verificationStatus,
        accountStatus,
        page,
        limit: 20,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ["admin-user-detail", selectedUserId],
    queryFn: () => AdminApi.getUserDetail(selectedUserId!),
    enabled: Boolean(selectedUserId),
  });

  const suspendRestoreMutation = useMutation({
    mutationFn: async (vars: {
      userId: string;
      mode: "suspend" | "restore";
      reason: string;
    }) =>
      vars.mode === "suspend"
        ? AdminApi.suspendUser(vars.userId, vars.reason)
        : AdminApi.restoreUser(vars.userId, vars.reason),
    onSuccess: () => {
      setActionError(null);
      setActionTarget(null);
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      if (selectedUserId) {
        queryClient.invalidateQueries({
          queryKey: ["admin-user-detail", selectedUserId],
        });
      }
    },
    onError: (err) => {
      setActionError(
        err instanceof AdminApiError ? err.message : "Operation failed."
      );
    },
  });

  const limitsMutation = useMutation({
    mutationFn: async (vars: {
      userId: string;
      dailyGenerationLimit: number | null;
      dailyAssistantLimit: number | null;
      reason: string;
    }) => AdminApi.updateUserLimits(vars.userId, vars),
    onSuccess: () => {
      setActionError(null);
      setLimitsTarget(null);
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      if (selectedUserId) {
        queryClient.invalidateQueries({
          queryKey: ["admin-user-detail", selectedUserId],
        });
      }
    },
    onError: (err) => {
      setActionError(
        err instanceof AdminApiError ? err.message : "Failed to update limits."
      );
    },
  });

  return (
    <AdminShell title="User Management" breadcrumb={[{ label: "Users" }]}>
      {({ admin }) => {
        const canManage = hasPermission(admin, "admin:users:manage");

        const columns: DataColumn<AdminUserSummaryDTO>[] = [
          {
            key: "user",
            header: "Account",
            render: (u) => (
              <button
                type="button"
                onClick={() => setSelectedUserId(u.userId)}
                className="text-left hover:underline"
              >
                <p className="font-semibold text-[#0F3D56]">{u.displayName}</p>
                <p className="text-xs text-slate-500">{u.email}</p>
                <p className="font-mono text-[11px] text-slate-400">
                  {u.userId}
                </p>
              </button>
            ),
          },
          {
            key: "status",
            header: "Status",
            render: (u) => (
              <div className="flex flex-wrap gap-1">
                <StatusBadge label={u.isSuspended ? "suspended" : "active"} />
                <StatusBadge
                  label={u.emailVerified ? "verified" : "unverified"}
                  tone={u.emailVerified ? "teal" : "amber"}
                />
              </div>
            ),
          },
          {
            key: "usage",
            header: "Trips / AI / Tickets",
            render: (u) => (
              <span className="text-xs font-medium text-slate-700">
                {u.tripCount} trips · {u.aiRequestCount} AI ·{" "}
                {u.supportTicketCount} tickets
              </span>
            ),
          },
          {
            key: "limits",
            header: "Limit Overrides",
            render: (u) => (
              <span className="text-xs text-slate-600">
                Gen: {u.usageLimitOverrides.dailyGenerationLimit ?? "Default"} ·
                Asst: {u.usageLimitOverrides.dailyAssistantLimit ?? "Default"}
              </span>
            ),
          },
          {
            key: "joined",
            header: "Registered",
            render: (u) => (
              <span className="text-xs text-slate-500">
                {u.createdAt.slice(0, 10)}
              </span>
            ),
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            render: (u) => (
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedUserId(u.userId)}
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Inspect
                </button>
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setLimitsTarget(u);
                        setGenLimitInput(
                          u.usageLimitOverrides.dailyGenerationLimit !== null
                            ? String(u.usageLimitOverrides.dailyGenerationLimit)
                            : ""
                        );
                        setAsstLimitInput(
                          u.usageLimitOverrides.dailyAssistantLimit !== null
                            ? String(u.usageLimitOverrides.dailyAssistantLimit)
                            : ""
                        );
                        setLimitsReason("");
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#0F3D56] hover:bg-slate-50"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      Limits
                    </button>
                    {u.isSuspended ? (
                      <button
                        type="button"
                        onClick={() =>
                          setActionTarget({ mode: "restore", user: u })
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-[#0D9488] px-2.5 py-1 text-xs font-medium text-white"
                      >
                        <UserCheck className="h-3 w-3" />
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setActionTarget({ mode: "suspend", user: u })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        <UserX className="h-3 w-3" />
                        Suspend
                      </button>
                    )}
                  </>
                )}
              </div>
            ),
          },
        ];

        return (
          <div className="space-y-4">
            {/* Search & Filters */}
            <div className="card-surface flex flex-wrap items-center gap-3 p-4">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by email, display name, or userId..."
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#0F3D56]"
                />
              </div>

              <select
                value={verificationStatus}
                onChange={(e) => {
                  setVerificationStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none"
              >
                <option value="all">All Verification</option>
                <option value="verified">Email Verified</option>
                <option value="unverified">Unverified</option>
              </select>

              <select
                value={accountStatus}
                onChange={(e) => {
                  setAccountStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none"
              >
                <option value="all">All Account Status</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="deleted">Deleted</option>
              </select>
            </div>

            {actionError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-700">
                {actionError}
              </div>
            )}

            {usersQuery.isLoading ? (
              <LoadingState message="Fetching user directory..." />
            ) : usersQuery.isError ? (
              <ErrorState
                message={(usersQuery.error as Error).message}
                onRetry={() => usersQuery.refetch()}
              />
            ) : (
              <DataTable
                columns={columns}
                rows={usersQuery.data?.items ?? []}
                rowKey={(u) => u.userId}
                page={page}
                limit={20}
                total={usersQuery.data?.total ?? 0}
                onPageChange={setPage}
                emptyMessage="No users match the active search or filters."
              />
            )}

            {/* User Detail Modal / Drawer */}
            {selectedUserId && (
              <div className="fixed inset-0 z-40 flex justify-end bg-[#17212A]/40">
                <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <h2 className="text-base font-bold text-[#17212A]">
                      User Account Inspection
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSelectedUserId(null)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {detailQuery.isLoading ? (
                    <div className="mt-6">
                      <LoadingState message="Loading account statistics..." />
                    </div>
                  ) : detailQuery.data ? (
                    <div className="mt-4 space-y-5 text-sm">
                      <div>
                        <p className="font-semibold text-[#0F3D56]">
                          {detailQuery.data.displayName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {detailQuery.data.email} · {detailQuery.data.userId}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <StatusBadge
                            label={
                              detailQuery.data.isSuspended
                                ? "suspended"
                                : "active"
                            }
                          />
                          <StatusBadge
                            label={`${detailQuery.data.activeSessionCount} active sessions`}
                            tone="primary"
                          />
                          <StatusBadge
                            label={`deletion: ${detailQuery.data.deletionStatus}`}
                          />
                        </div>
                        {detailQuery.data.suspendedReason && (
                          <p className="mt-2 rounded-lg bg-rose-50 p-2.5 text-xs text-rose-700">
                            Suspension reason: {detailQuery.data.suspendedReason}
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-[#F5F8FA] p-4">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Aggregate Trip Statistics
                        </p>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <span>
                            Saved Trips:{" "}
                            <strong>
                              {detailQuery.data.tripStats.totalSavedTrips}
                            </strong>
                          </span>
                          <span>
                            Completed:{" "}
                            <strong>
                              {detailQuery.data.tripStats.completedTripsCount}
                            </strong>
                          </span>
                          <span>
                            Ongoing:{" "}
                            <strong>
                              {detailQuery.data.tripStats.ongoingTripsCount}
                            </strong>
                          </span>
                          <span>
                            Total Days:{" "}
                            <strong>
                              {detailQuery.data.tripStats.totalTravelDays}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-[#F5F8FA] p-4">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          AI Usage Summary (Aggregate Only)
                        </p>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <span>
                            Total AI Calls:{" "}
                            <strong>
                              {detailQuery.data.aiUsage.totalRequests}
                            </strong>
                          </span>
                          <span>
                            Est. Spend:{" "}
                            <strong>
                              {detailQuery.data.aiUsage.estimatedCostUsd !== null
                                ? `$${detailQuery.data.aiUsage.estimatedCostUsd.toFixed(4)}`
                                : "Unavailable"}
                            </strong>
                          </span>
                          <span>
                            Input Tokens:{" "}
                            <strong>
                              {detailQuery.data.aiUsage.totalInputTokens.toLocaleString()}
                            </strong>
                          </span>
                          <span>
                            Output Tokens:{" "}
                            <strong>
                              {detailQuery.data.aiUsage.totalOutputTokens.toLocaleString()}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Support Ticket History ({detailQuery.data.supportTickets.length})
                        </p>
                        {detailQuery.data.supportTickets.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            No support tickets submitted.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {detailQuery.data.supportTickets.map((t) => (
                              <div
                                key={t.ticketId}
                                className="rounded-lg border border-slate-200 p-3 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[#17212A]">
                                    {t.subject}
                                  </span>
                                  <StatusBadge label={t.status} />
                                </div>
                                <p className="mt-1 text-slate-500">
                                  {t.ticketId} · {t.createdAt.slice(0, 10)}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )}

            {/* Suspend / Restore Dialog */}
            <ConfirmDialog
              open={Boolean(actionTarget)}
              title={
                actionTarget?.mode === "suspend"
                  ? `Suspend ${actionTarget.user.email}?`
                  : `Restore ${actionTarget?.user.email}?`
              }
              description={
                actionTarget?.mode === "suspend"
                  ? "Suspending this account immediately revokes all active mobile sessions and blocks protected API requests."
                  : "Restoring this account re-enables sign-in and normal trip planning access."
              }
              confirmLabel={
                actionTarget?.mode === "suspend"
                  ? "Suspend Account"
                  : "Restore Account"
              }
              danger={actionTarget?.mode === "suspend"}
              requireReason
              minReasonLength={actionTarget?.mode === "suspend" ? 5 : 3}
              isSubmitting={suspendRestoreMutation.isPending}
              onCancel={() => setActionTarget(null)}
              onConfirm={async (reason) => {
                if (!actionTarget) return;
                await suspendRestoreMutation.mutateAsync({
                  userId: actionTarget.user.userId,
                  mode: actionTarget.mode,
                  reason,
                });
              }}
            />

            {/* Usage Limit Override Dialog */}
            {limitsTarget && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17212A]/45 p-4">
                <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
                  <h3 className="text-base font-semibold text-[#17212A]">
                    Usage Limit Overrides — {limitsTarget.email}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Leave blank to fall back to global application defaults.
                  </p>
                  <div className="mt-4 space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Daily AI Itinerary Generation Limit (0-500)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={genLimitInput}
                        onChange={(e) => setGenLimitInput(e.target.value)}
                        placeholder="Default"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Daily AI Assistant Request Limit (0-1000)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={asstLimitInput}
                        onChange={(e) => setAsstLimitInput(e.target.value)}
                        placeholder="Default"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Audit Reason *
                      </label>
                      <input
                        type="text"
                        value={limitsReason}
                        onChange={(e) => setLimitsReason(e.target.value)}
                        placeholder="Reason for usage quota adjustment..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="mt-5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setLimitsTarget(null)}
                      className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={
                        limitsMutation.isPending || limitsReason.trim().length < 3
                      }
                      onClick={() =>
                        limitsMutation.mutate({
                          userId: limitsTarget.userId,
                          dailyGenerationLimit:
                            genLimitInput.trim() === ""
                              ? null
                              : Number(genLimitInput),
                          dailyAssistantLimit:
                            asstLimitInput.trim() === ""
                              ? null
                              : Number(asstLimitInput),
                          reason: limitsReason.trim(),
                        })
                      }
                      className="rounded-lg bg-[#0F3D56] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {limitsMutation.isPending ? "Saving..." : "Save Overrides"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      }}
    </AdminShell>
  );
}
