"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Send, XCircle } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, AdminApiError, hasPermission } from "@/lib/apiClient";
import type { AnnouncementAudience, AnnouncementDTO } from "@/lib/types";

export default function AdminNotificationsPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] =
    useState<AnnouncementAudience>("all_opted_in");
  const [testModeOnly, setTestModeOnly] = useState(true);
  const [sendTarget, setSendTarget] = useState<AnnouncementDTO | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["admin-announcements"],
    queryFn: () => AdminApi.listAnnouncements(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      AdminApi.createAnnouncement({
        title: title.trim(),
        body: body.trim(),
        audience,
        testModeOnly,
      }),
    onSuccess: () => {
      setTitle("");
      setBody("");
      setNotice("Announcement draft created.");
      queryClient.invalidateQueries({ queryKey: ["admin-announcements"] });
    },
    onError: (err) =>
      setNotice(err instanceof AdminApiError ? err.message : "Failed to create."),
  });

  const sendMutation = useMutation({
    mutationFn: (id: string) => AdminApi.sendAnnouncement(id),
    onSuccess: (ann) => {
      setSendTarget(null);
      setNotice(
        `Processed '${ann.title}': ${ann.eligibleRecipientCount} eligible opted-in users (${ann.deliveredCount} delivered).`
      );
      queryClient.invalidateQueries({ queryKey: ["admin-announcements"] });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => AdminApi.cancelAnnouncement(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-announcements"] });
    },
  });

  return (
    <AdminShell
      title="Notification Campaigns & Announcements"
      breadcrumb={[{ label: "Notifications" }]}
    >
      {({ admin }) => {
        const canSend = hasPermission(admin, "admin:notifications:send");
        const cols: DataColumn<AnnouncementDTO>[] = [
          {
            key: "title",
            header: "Campaign",
            render: (a) => (
              <div>
                <p className="font-semibold text-[#17212A]">{a.title}</p>
                <p className="text-xs text-slate-600">{a.body}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Audience: {a.audience} ·{" "}
                  {a.testModeOnly ? "Test/Simulated Mode" : "Live Delivery Eligible"}
                </p>
              </div>
            ),
          },
          {
            key: "status",
            header: "Status",
            render: (a) => <StatusBadge label={a.status} />,
          },
          {
            key: "stats",
            header: "Recipients",
            render: (a) => (
              <span className="text-xs text-slate-600">
                {a.eligibleRecipientCount} eligible · {a.deliveredCount} delivered
              </span>
            ),
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            render: (a) =>
              canSend && (a.status === "draft" || a.status === "scheduled") ? (
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSendTarget(a)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#0F3D56] px-2.5 py-1 text-xs font-medium text-white"
                  >
                    <Send className="h-3 w-3" />
                    Dispatch
                  </button>
                  <button
                    type="button"
                    onClick={() => cancelMutation.mutate(a.announcementId)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600"
                  >
                    <XCircle className="h-3 w-3" />
                    Cancel
                  </button>
                </div>
              ) : null,
          },
        ];

        return (
          <div className="space-y-6">
            {notice && (
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-[#0F3D56]">
                {notice}
              </div>
            )}

            {canSend && (
              <div className="card-surface p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#0D9488]" />
                  <h2 className="text-sm font-semibold text-[#17212A]">
                    Draft Consented Announcement
                  </h2>
                </div>
                <p className="mb-3 text-xs text-slate-500">
                  Respects user notification preferences (opt-in only). Live pushes are suppressed automatically in non-production environments or when Test Mode is enabled.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Announcement title"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={audience}
                    onChange={(e) =>
                      setAudience(e.target.value as AnnouncementAudience)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="all_opted_in">All Opted-in Users</option>
                    <option value="active_last_30d">Active Last 30 Days</option>
                    <option value="upcoming_trip_owners">
                      Upcoming Trip Owners
                    </option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Notification message body..."
                  className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="mt-3 flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={testModeOnly}
                      onChange={(e) => setTestModeOnly(e.target.checked)}
                    />
                    Test mode only (simulate delivery counts without live pushes)
                  </label>
                  <button
                    type="button"
                    disabled={
                      createMutation.isPending ||
                      title.trim().length < 3 ||
                      body.trim().length < 5
                    }
                    onClick={() => createMutation.mutate()}
                    className="rounded-lg bg-[#0F3D56] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Save Draft Campaign
                  </button>
                </div>
              </div>
            )}

            {listQuery.isLoading ? (
              <LoadingState message="Loading announcement history..." />
            ) : listQuery.isError ? (
              <ErrorState
                message={(listQuery.error as Error).message}
                onRetry={() => listQuery.refetch()}
              />
            ) : (
              <DataTable
                columns={cols}
                rows={listQuery.data ?? []}
                rowKey={(a) => a.announcementId}
                emptyMessage="No notification campaigns created yet."
              />
            )}

            <ConfirmDialog
              open={Boolean(sendTarget)}
              title={`Confirm Dispatch: ${sendTarget?.title ?? ""}`}
              description={`Audience: ${sendTarget?.audience}. ${
                sendTarget?.testModeOnly
                  ? "Test mode enabled: delivery will be simulated cleanly."
                  : "All eligible opted-in recipients will receive this announcement in production."
              }`}
              confirmLabel="Confirm & Dispatch"
              isSubmitting={sendMutation.isPending}
              onCancel={() => setSendTarget(null)}
              onConfirm={async () => {
                if (sendTarget) {
                  await sendMutation.mutateAsync(sendTarget.announcementId);
                }
              }}
            />
          </div>
        );
      }}
    </AdminShell>
  );
}
