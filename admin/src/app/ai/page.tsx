"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, CheckCircle2, Play, RotateCcw, ShieldAlert } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, AdminApiError, hasPermission } from "@/lib/apiClient";
import type { PromptFeatureKey } from "@/lib/types";

export default function AdminAiAndPromptsPage() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<string | null>(null);

  // Config edits
  const [model, setModel] = useState("");
  const [dailyGen, setDailyGen] = useState("");
  const [dailyAsst, setDailyAsst] = useState("");
  const [maxDays, setMaxDays] = useState("");
  const [maxTokens, setMaxTokens] = useState("");
  const [timeoutMs, setTimeoutMs] = useState("");
  const [configReason, setConfigReason] = useState("");

  // New prompt draft
  const [feature, setFeature] = useState<PromptFeatureKey>("itinerary");
  const [version, setVersion] = useState("");
  const [title, setTitle] = useState("");
  const [editableGuidance, setEditableGuidance] = useState("");
  const [changeNote, setChangeNote] = useState("");

  const metricsQuery = useQuery({
    queryKey: ["admin-ai-metrics"],
    queryFn: async () => {
      const data = await AdminApi.getAiMetrics();
      if (!model) setModel(data.config.approvedAiModel);
      if (!dailyGen) setDailyGen(String(data.config.dailyItineraryGenerationLimit));
      if (!dailyAsst) setDailyAsst(String(data.config.dailyAssistantRequestLimit));
      if (!maxDays) setMaxDays(String(data.config.maxTripDays));
      if (!maxTokens) setMaxTokens(String(data.config.aiMaxOutputTokens));
      if (!timeoutMs) setTimeoutMs(String(data.config.aiRequestTimeoutMs));
      return data;
    },
  });

  const promptsQuery = useQuery({
    queryKey: ["admin-prompts"],
    queryFn: () => AdminApi.listPrompts(),
  });

  const updateConfigMutation = useMutation({
    mutationFn: () =>
      AdminApi.updateAiConfig({
        approvedAiModel: model,
        dailyItineraryGenerationLimit: Number(dailyGen),
        dailyAssistantRequestLimit: Number(dailyAsst),
        maxTripDays: Number(maxDays),
        aiMaxOutputTokens: Number(maxTokens),
        aiRequestTimeoutMs: Number(timeoutMs),
        reason: configReason.trim(),
      }),
    onSuccess: () => {
      setConfigReason("");
      setNotice("AI configuration updated and audited.");
      queryClient.invalidateQueries({ queryKey: ["admin-ai-metrics"] });
    },
    onError: (err) =>
      setNotice(err instanceof AdminApiError ? err.message : "Update failed."),
  });

  const createDraftMutation = useMutation({
    mutationFn: () =>
      AdminApi.createPromptDraft({
        feature,
        version: version.trim(),
        title: title.trim(),
        editableGuidance: editableGuidance.trim(),
        changeNote: changeNote.trim(),
      }),
    onSuccess: () => {
      setVersion("");
      setTitle("");
      setEditableGuidance("");
      setChangeNote("");
      setNotice("Draft prompt created.");
      queryClient.invalidateQueries({ queryKey: ["admin-prompts"] });
    },
    onError: (err) =>
      setNotice(err instanceof AdminApiError ? err.message : "Draft creation failed."),
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => AdminApi.publishPrompt(id),
    onSuccess: () => {
      setNotice("Prompt version published.");
      queryClient.invalidateQueries({ queryKey: ["admin-prompts"] });
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: (vars: { feature: PromptFeatureKey; targetPromptId: string }) =>
      AdminApi.rollbackPrompt(vars.feature, vars.targetPromptId),
    onSuccess: () => {
      setNotice("Rolled back to selected prompt version.");
      queryClient.invalidateQueries({ queryKey: ["admin-prompts"] });
    },
    onError: (err) =>
      setNotice(err instanceof AdminApiError ? err.message : "Rollback failed."),
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => AdminApi.testPrompt(id),
    onSuccess: (res) => {
      setDryRunResult(res.renderedSystemPreview);
    },
  });

  return (
    <AdminShell
      title="AI Governance & Prompt Console"
      breadcrumb={[{ label: "AI & Prompts" }]}
    >
      {({ admin }) => {
        if (metricsQuery.isLoading) {
          return <LoadingState message="Loading AI telemetry and models..." />;
        }
        if (metricsQuery.isError || !metricsQuery.data) {
          return (
            <ErrorState
              message={(metricsQuery.error as Error)?.message || "Failed to load AI console."}
              onRetry={() => metricsQuery.refetch()}
            />
          );
        }

        const ai = metricsQuery.data;
        const canConfigure = hasPermission(admin, "admin:ai:configure");
        const canManagePrompts = hasPermission(admin, "admin:prompts:manage");

        return (
          <div className="space-y-6">
            {notice && (
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-[#0F3D56]">
                {notice}
              </div>
            )}

            {/* Telemetry Summary */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatBox label="Total AI Requests" value={ai.totalRequests.toLocaleString()} />
              <StatBox
                label="Success / Failure Rate"
                value={
                  ai.successRatePct !== null
                    ? `${ai.successRatePct}% / ${ai.failureRatePct}%`
                    : "No requests"
                }
              />
              <StatBox
                label="Avg / P95 Latency"
                value={
                  ai.avgLatencyMs !== null
                    ? `${ai.avgLatencyMs} ms / ${ai.p95LatencyMs ?? "—"} ms`
                    : "Unavailable"
                }
              />
              <StatBox
                label="Tokens & Est. Cost"
                value={`${(ai.inputTokens + ai.outputTokens).toLocaleString()} tok · ${
                  ai.estimatedCostUsd !== null ? `$${ai.estimatedCostUsd.toFixed(4)}` : "—"
                }`}
              />
            </div>

            {/* Model & Safety Limits */}
            <div className="card-surface p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[#7C3AED]" />
                  <h2 className="text-sm font-semibold text-[#17212A]">
                    AI Limits &amp; Approved Model Configuration
                  </h2>
                </div>
                <StatusBadge label={ai.config.approvedAiModel} tone="purple" />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs text-slate-600">
                  Approved Model
                  <select
                    disabled={!canConfigure}
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#17212A]"
                  >
                    <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                    <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite</option>
                    <option value="gemini-2.5-flash">gemini-2.5-flash</option>
                    <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite</option>
                    <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                  </select>
                </label>
                <label className="text-xs text-slate-600">
                  Daily Itinerary Limit (1-200)
                  <input
                    type="number"
                    disabled={!canConfigure}
                    value={dailyGen}
                    onChange={(e) => setDailyGen(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Daily Assistant Limit (1-500)
                  <input
                    type="number"
                    disabled={!canConfigure}
                    value={dailyAsst}
                    onChange={(e) => setDailyAsst(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Max Trip Days (1-30)
                  <input
                    type="number"
                    disabled={!canConfigure}
                    value={maxDays}
                    onChange={(e) => setMaxDays(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Max Output Tokens (512-16384)
                  <input
                    type="number"
                    disabled={!canConfigure}
                    value={maxTokens}
                    onChange={(e) => setMaxTokens(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Request Timeout ms (5000-120000)
                  <input
                    type="number"
                    disabled={!canConfigure}
                    value={timeoutMs}
                    onChange={(e) => setTimeoutMs(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              {canConfigure && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={configReason}
                    onChange={(e) => setConfigReason(e.target.value)}
                    placeholder="Reason for AI configuration change (audited)..."
                    className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={
                      updateConfigMutation.isPending ||
                      configReason.trim().length < 3
                    }
                    onClick={() => updateConfigMutation.mutate()}
                    className="rounded-lg bg-[#0F3D56] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Save AI Configuration
                  </button>
                </div>
              )}
            </div>

            {/* Prompt Governance */}
            <div className="card-surface p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#17212A]">
                  Versioned Editorial Prompt Guidance
                </h2>
              </div>

              <div className="mb-4 flex items-start gap-2 rounded-lg border border-purple-200 bg-purple-50/70 p-3 text-xs text-purple-900">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#7C3AED]" />
                <span>
                  Security-critical instructions, ownership boundaries, and JSON schema validation remain locked inside backend source code. Editable guidance can only refine travel planning style.
                </span>
              </div>

              <div className="space-y-2.5">
                {(promptsQuery.data ?? []).map((p) => (
                  <div
                    key={p.promptId}
                    className="rounded-xl border border-slate-200 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#17212A]">
                            {p.title}
                          </span>
                          <StatusBadge label={p.feature} tone="purple" />
                          <StatusBadge label={p.status} />
                        </div>
                        <p className="text-xs text-slate-500">
                          Version {p.version} · {p.changeNote}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {canManagePrompts && (
                          <>
                            <button
                              type="button"
                              onClick={() => testMutation.mutate(p.promptId)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                            >
                              <Play className="h-3 w-3" />
                              Synthetic Test
                            </button>
                            {p.status === "archived" && (
                              <button
                                type="button"
                                onClick={() =>
                                  rollbackMutation.mutate({
                                    feature: p.feature,
                                    targetPromptId: p.promptId,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Rollback Here
                              </button>
                            )}
                            {p.status === "draft" && (
                              <button
                                type="button"
                                onClick={() => publishMutation.mutate(p.promptId)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#0D9488] px-2.5 py-1 text-xs font-medium text-white"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Publish
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 rounded-lg bg-[#F5F8FA] p-2.5 text-xs text-slate-700">
                      {p.editableGuidance}
                    </p>
                  </div>
                ))}
              </div>

              {dryRunResult && (
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-xs text-slate-100">
                  <p className="mb-1 text-[11px] uppercase text-[#0D9488]">
                    Synthetic Prompt Test Preview
                  </p>
                  <pre className="whitespace-pre-wrap">{dryRunResult}</pre>
                </div>
              )}

              {canManagePrompts && (
                <div className="mt-5 border-t border-slate-200 pt-4">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Create New Draft Prompt Version
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <select
                      value={feature}
                      onChange={(e) => setFeature(e.target.value as PromptFeatureKey)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="discovery">discovery</option>
                      <option value="itinerary">itinerary</option>
                      <option value="assistant">assistant</option>
                    </select>
                    <input
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      placeholder="Version tag (e.g. v2.1.0)"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Prompt title"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={editableGuidance}
                    onChange={(e) => setEditableGuidance(e.target.value)}
                    placeholder="Editorial planning guidance (min 10 chars)..."
                    className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="mt-3 flex flex-wrap gap-3">
                    <input
                      value={changeNote}
                      onChange={(e) => setChangeNote(e.target.value)}
                      placeholder="Change note for audit trail..."
                      className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={createDraftMutation.isPending}
                      onClick={() => createDraftMutation.mutate()}
                      className="rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Create Draft Version
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      }}
    </AdminShell>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-surface p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1.5 text-lg font-bold text-[#17212A]">{value}</p>
    </div>
  );
}
