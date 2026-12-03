"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Lock, X } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, hasPermission } from "@/lib/apiClient";
import type { AdminSupportTicketDetailDTO } from "@/lib/types";

export default function AdminSupportPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replyMessage, setReplyMessage] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [nextPriority, setNextPriority] = useState("");

  const listQuery = useQuery({
    queryKey: ["admin-tickets", statusFilter, priorityFilter],
    queryFn: () =>
      AdminApi.listSupportTickets({
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ["admin-ticket-detail", selectedTicketId],
    queryFn: async () => {
      const d = await AdminApi.getSupportTicket(selectedTicketId!);
      setNextStatus(d.status);
      setNextPriority(d.priority || "medium");
      return d;
    },
    enabled: Boolean(selectedTicketId),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      AdminApi.updateSupportTicket(selectedTicketId!, {
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(nextPriority ? { priority: nextPriority } : {}),
        ...(replyMessage.trim() ? { replyMessage: replyMessage.trim() } : {}),
        ...(internalNote.trim() ? { internalNote: internalNote.trim() } : {}),
      }),
    onSuccess: () => {
      setReplyMessage("");
      setInternalNote("");
      queryClient.invalidateQueries({ queryKey: ["admin-tickets"] });
      queryClient.invalidateQueries({
        queryKey: ["admin-ticket-detail", selectedTicketId],
      });
    },
  });

  return (
    <AdminShell
      title="Support Request Queue"
      breadcrumb={[{ label: "Support Desk" }]}
    >
      {({ admin }) => {
        const canManage = hasPermission(admin, "admin:support:manage");
        const cols: DataColumn<AdminSupportTicketDetailDTO>[] = [
          {
            key: "subject",
            header: "Ticket",
            render: (t) => (
              <button
                type="button"
                onClick={() => setSelectedTicketId(t.ticketId)}
                className="text-left hover:underline"
              >
                <p className="font-semibold text-[#0F3D56]">{t.subject}</p>
                <p className="font-mono text-[11px] text-slate-500">
                  {t.ticketId} · {t.userEmail || t.userId}
                </p>
              </button>
            ),
          },
          {
            key: "category",
            header: "Category",
            render: (t) => (
              <span className="text-xs capitalize text-slate-700">
                {t.category.replace(/_/g, " ")}
              </span>
            ),
          },
          {
            key: "priority",
            header: "Priority",
            render: (t) => <StatusBadge label={t.priority || "medium"} />,
          },
          {
            key: "status",
            header: "Status",
            render: (t) => <StatusBadge label={t.status} />,
          },
          {
            key: "updated",
            header: "Updated",
            render: (t) => (
              <span className="text-xs text-slate-500">
                {t.updatedAt.slice(0, 10)}
              </span>
            ),
          },
        ];

        return (
          <div className="space-y-4">
            <div className="card-surface flex flex-wrap gap-3 p-4">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All Statuses</option>
                <option value="submitted">Submitted</option>
                <option value="in_review">In Review</option>
                <option value="in_progress">In Progress</option>
                <option value="awaiting_user">Awaiting User</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All Priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            {listQuery.isLoading ? (
              <LoadingState message="Loading support tickets..." />
            ) : listQuery.isError ? (
              <ErrorState
                message={(listQuery.error as Error).message}
                onRetry={() => listQuery.refetch()}
              />
            ) : (
              <DataTable
                columns={cols}
                rows={listQuery.data?.items ?? []}
                rowKey={(t) => t.ticketId}
                emptyMessage="No support tickets in this queue."
              />
            )}

            {selectedTicketId && detailQuery.data && (
              <div className="fixed inset-0 z-50 flex justify-end bg-[#17212A]/45">
                <div className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <div>
                      <h2 className="text-base font-bold text-[#17212A]">
                        {detailQuery.data.subject}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {detailQuery.data.ticketId} · {detailQuery.data.userEmail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedTicketId(null)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-4 space-y-4 text-sm">
                    <p className="rounded-xl border border-slate-200 bg-[#F5F8FA] p-3.5 text-slate-700">
                      {detailQuery.data.description}
                    </p>

                    <div>
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#0F3D56]">
                        <MessageSquare className="h-3.5 w-3.5" />
                        User-Visible Replies ({detailQuery.data.replies?.length ?? 0})
                      </p>
                      <div className="space-y-2">
                        {(detailQuery.data.replies ?? []).map((r) => (
                          <div
                            key={r.replyId}
                            className="rounded-lg border border-slate-200 p-3 text-xs"
                          >
                            <p className="font-semibold text-[#0F3D56]">
                              {r.authorLabel} · {r.createdAt.slice(0, 10)}
                            </p>
                            <p className="mt-1 text-slate-700">{r.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-800">
                        <Lock className="h-3.5 w-3.5" />
                        Internal Admin Notes ({detailQuery.data.internalNotes.length}) — Never Exposed to User
                      </p>
                      <div className="space-y-2">
                        {detailQuery.data.internalNotes.map((n) => (
                          <div
                            key={n.noteId}
                            className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950"
                          >
                            <p className="font-mono text-[11px] text-amber-700">
                              {n.adminId} · {n.createdAt.slice(0, 10)}
                            </p>
                            <p className="mt-1">{n.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {canManage && (
                      <div className="space-y-3 border-t border-slate-200 pt-4">
                        <div className="grid grid-cols-2 gap-3">
                          <select
                            value={nextStatus}
                            onChange={(e) => setNextStatus(e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                          >
                            <option value="submitted">submitted</option>
                            <option value="open">open</option>
                            <option value="in_review">in_review</option>
                            <option value="in_progress">in_progress</option>
                            <option value="awaiting_user">awaiting_user</option>
                            <option value="resolved">resolved</option>
                            <option value="closed">closed</option>
                          </select>
                          <select
                            value={nextPriority}
                            onChange={(e) => setNextPriority(e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                          >
                            <option value="low">low</option>
                            <option value="medium">medium</option>
                            <option value="high">high</option>
                            <option value="urgent">urgent</option>
                          </select>
                        </div>

                        <textarea
                          rows={2}
                          value={replyMessage}
                          onChange={(e) => setReplyMessage(e.target.value)}
                          placeholder="Public reply visible to user in mobile Help & Support..."
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                        <textarea
                          rows={2}
                          value={internalNote}
                          onChange={(e) => setInternalNote(e.target.value)}
                          placeholder="Internal operational note (private to admins)..."
                          className="w-full rounded-lg border border-amber-300 bg-amber-50/40 px-3 py-2 text-xs"
                        />

                        <button
                          type="button"
                          disabled={updateMutation.isPending}
                          onClick={() => updateMutation.mutate()}
                          className="w-full rounded-lg bg-[#0F3D56] px-4 py-2 text-xs font-semibold text-white"
                        >
                          {updateMutation.isPending
                            ? "Updating Ticket..."
                            : "Save Triage & Send Updates"}
                        </button>
                      </div>
                    )}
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
