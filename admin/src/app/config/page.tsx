"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Settings } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, AdminApiError, hasPermission } from "@/lib/apiClient";
import type { FeatureFlagsDTO } from "@/lib/types";

export default function AdminConfigPage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [minVer, setMinVer] = useState("1.0.0");
  const [recVer, setRecVer] = useState("1.0.0");
  const [flags, setFlags] = useState<FeatureFlagsDTO | null>(null);
  const [changeNote, setChangeNote] = useState("");
  const [rollbackVersion, setRollbackVersion] = useState<number | null>(null);

  const cfgQuery = useQuery({
    queryKey: ["admin-config"],
    queryFn: async () => {
      const c = await AdminApi.getConfig();
      setMaintenanceMode(c.maintenanceMode);
      setMaintenanceMessage(c.maintenanceMessage);
      setMinVer(c.minSupportedAppVersion);
      setRecVer(c.recommendedAppVersion);
      setFlags(c.featureFlags);
      return c;
    },
  });

  const historyQuery = useQuery({
    queryKey: ["admin-config-history"],
    queryFn: () => AdminApi.getConfigHistory(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      AdminApi.updateConfig({
        maintenanceMode,
        maintenanceMessage: maintenanceMessage.trim(),
        minSupportedAppVersion: minVer.trim(),
        recommendedAppVersion: recVer.trim(),
        ...(flags ? { featureFlags: flags } : {}),
        changeNote: changeNote.trim(),
      }),
    onSuccess: (updated) => {
      setChangeNote("");
      setNotice(`Configuration saved as version v${updated.configVersion}.`);
      queryClient.invalidateQueries({ queryKey: ["admin-config"] });
      queryClient.invalidateQueries({ queryKey: ["admin-config-history"] });
    },
    onError: (err) =>
      setNotice(err instanceof AdminApiError ? err.message : "Save failed."),
  });

  const rollbackMutation = useMutation({
    mutationFn: (vars: { version: number; reason: string }) =>
      AdminApi.rollbackConfig(vars.version, vars.reason),
    onSuccess: (updated) => {
      setRollbackVersion(null);
      setNotice(`Rolled back configuration to new version v${updated.configVersion}.`);
      queryClient.invalidateQueries({ queryKey: ["admin-config"] });
      queryClient.invalidateQueries({ queryKey: ["admin-config-history"] });
    },
  });

  return (
    <AdminShell
      title="Application Configuration & Feature Flags"
      breadcrumb={[{ label: "App Config" }]}
    >
      {({ admin }) => {
        if (cfgQuery.isLoading || !flags) {
          return <LoadingState message="Loading application configuration..." />;
        }
        if (cfgQuery.isError || !cfgQuery.data) {
          return (
            <ErrorState
              message={(cfgQuery.error as Error)?.message || "Failed to load config."}
              onRetry={() => cfgQuery.refetch()}
            />
          );
        }

        const cfg = cfgQuery.data;
        const canWrite = hasPermission(admin, "admin:config:write");

        return (
          <div className="space-y-6">
            {notice && (
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-[#0F3D56]">
                {notice}
              </div>
            )}

            <div className="card-surface p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Settings className="h-4 w-4 text-[#0F3D56]" />
                  <h2 className="text-sm font-semibold text-[#17212A]">
                    Runtime Settings &amp; Maintenance
                  </h2>
                </div>
                <StatusBadge label={`v${cfg.configVersion}`} tone="primary" />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#17212A]">
                  <input
                    type="checkbox"
                    disabled={!canWrite}
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                  />
                  Enable Maintenance Mode (keeps downloaded offline trips readable)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-600">
                    Min App Version
                    <input
                      disabled={!canWrite}
                      value={minVer}
                      onChange={(e) => setMinVer(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    Recommended Version
                    <input
                      disabled={!canWrite}
                      value={recVer}
                      onChange={(e) => setRecVer(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </label>
                </div>
              </div>

              <div className="mt-3">
                <label className="mb-1 block text-xs text-slate-600">
                  Maintenance Notice Message
                </label>
                <input
                  disabled={!canWrite}
                  value={maintenanceMessage}
                  onChange={(e) => setMaintenanceMessage(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="mt-5 border-t border-slate-200 pt-4">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Feature Flags
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {(Object.keys(flags) as (keyof FeatureFlagsDTO)[]).map((k) => (
                    <label
                      key={k}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F5F8FA] p-2.5 text-xs font-medium text-[#17212A]"
                    >
                      <input
                        type="checkbox"
                        disabled={!canWrite}
                        checked={flags[k]}
                        onChange={(e) =>
                          setFlags((prev) =>
                            prev ? { ...prev, [k]: e.target.checked } : prev
                          )
                        }
                      />
                      <span>{k}</span>
                    </label>
                  ))}
                </div>
              </div>

              {canWrite && (
                <div className="mt-4 flex flex-wrap gap-3">
                  <input
                    value={changeNote}
                    onChange={(e) => setChangeNote(e.target.value)}
                    placeholder="Change note for configuration history & audit..."
                    className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={saveMutation.isPending || changeNote.trim().length < 3}
                    onClick={() => saveMutation.mutate()}
                    className="rounded-lg bg-[#0F3D56] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Publish Configuration
                  </button>
                </div>
              )}
            </div>

            <div className="card-surface p-5">
              <h2 className="mb-3 text-sm font-semibold text-[#17212A]">
                Configuration Version History &amp; Rollback
              </h2>
              <div className="divide-y divide-slate-100">
                {(historyQuery.data ?? []).map((h) => (
                  <div
                    key={h.versionId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#0F3D56]">
                        v{h.configVersion}
                      </span>{" "}
                      · <span className="text-slate-700">{h.changeNote}</span>
                      <p className="text-[11px] text-slate-400">
                        {new Date(h.createdAt).toLocaleString()} · admin:{" "}
                        {h.changedByAdminId ?? "system"}
                      </p>
                    </div>
                    {canWrite && h.configVersion !== cfg.configVersion && (
                      <button
                        type="button"
                        onClick={() => setRollbackVersion(h.configVersion)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Rollback to v{h.configVersion}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <ConfirmDialog
              open={rollbackVersion !== null}
              title={`Rollback Configuration to v${rollbackVersion}?`}
              description="This restores all flags, limits, and maintenance settings from the selected snapshot as a new audited configuration version."
              confirmLabel="Confirm Rollback"
              requireReason
              isSubmitting={rollbackMutation.isPending}
              onCancel={() => setRollbackVersion(null)}
              onConfirm={async (reason) => {
                if (rollbackVersion !== null) {
                  await rollbackMutation.mutateAsync({
                    version: rollbackVersion,
                    reason,
                  });
                }
              }}
            />
          </div>
        );
      }}
    </AdminShell>
  );
}
