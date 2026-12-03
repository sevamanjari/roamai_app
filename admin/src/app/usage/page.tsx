"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, DollarSign, ShieldAlert } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AdminShell } from "@/components/AdminShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, AdminApiError, hasPermission } from "@/lib/apiClient";
import type {
  ProviderInvoiceReconciliationDTO,
  ProviderPricingVersionDTO,
  TrackedProviderName,
  TrackedServiceCategory,
} from "@/lib/types";

export default function AdminUsageAndCostsPage() {
  const queryClient = useQueryClient();
  const [providerFilter, setProviderFilter] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);

  // Cost Controls
  const [dailyLimit, setDailyLimit] = useState("");
  const [monthlyLimit, setMonthlyLimit] = useState("");
  const [warningPct, setWarningPct] = useState("80");
  const [exceededPolicy, setExceededPolicy] = useState("warn_only");
  const [emergencyConfirm, setEmergencyConfirm] = useState<{
    nextState: boolean;
  } | null>(null);

  // New pricing form
  const [pProvider, setPProvider] = useState<TrackedProviderName>("gemini");
  const [pService, setPService] = useState<TrackedServiceCategory>("ai");
  const [pModel, setPModel] = useState("gemini-2.5-flash");
  const [pUnit, setPUnit] = useState<"per_1m_tokens" | "per_1k_requests" | "per_request">("per_1m_tokens");
  const [pIn, setPIn] = useState("0.15");
  const [pOut, setPOut] = useState("0.60");
  const [pFlat, setPFlat] = useState("");
  const [pAvailable, setPAvailable] = useState(true);

  // Invoice reconciliation form
  const [invProvider, setInvProvider] = useState<TrackedProviderName>("gemini");
  const [invPeriod, setInvPeriod] = useState(
    new Date().toISOString().slice(0, 7)
  );
  const [invAmount, setInvAmount] = useState("");
  const [invRef, setInvRef] = useState("");

  const usageQuery = useQuery({
    queryKey: ["admin-usage", providerFilter],
    queryFn: async () => {
      const data = await AdminApi.getUsageSummary(
        providerFilter
          ? { provider: providerFilter as TrackedProviderName }
          : undefined
      );
      if (dailyLimit === "" && data.costControls.dailyEstimatedSpendLimitUsd !== null) {
        setDailyLimit(String(data.costControls.dailyEstimatedSpendLimitUsd));
      }
      if (monthlyLimit === "" && data.costControls.monthlyEstimatedSpendLimitUsd !== null) {
        setMonthlyLimit(String(data.costControls.monthlyEstimatedSpendLimitUsd));
      }
      setWarningPct(String(data.costControls.warningThresholdPct));
      setExceededPolicy(data.costControls.exceededPolicy);
      return data;
    },
  });

  const pricingQuery = useQuery({
    queryKey: ["admin-pricing"],
    queryFn: () => AdminApi.listPricing(),
  });

  const invoicesQuery = useQuery({
    queryKey: ["admin-invoices"],
    queryFn: () => AdminApi.listInvoices(),
  });

  const updateCostControlsMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      AdminApi.updateCostControls(body),
    onSuccess: () => {
      setEmergencyConfirm(null);
      setNotice("Cost control settings updated.");
      queryClient.invalidateQueries({ queryKey: ["admin-usage"] });
    },
    onError: (err) =>
      setNotice(err instanceof AdminApiError ? err.message : "Update failed."),
  });

  const createPricingMutation = useMutation({
    mutationFn: () =>
      AdminApi.createPricing({
        provider: pProvider,
        service: pService,
        modelOrTier: pModel.trim(),
        unitType: pUnit,
        inputRate: pIn.trim() ? Number(pIn) : null,
        outputRate: pOut.trim() ? Number(pOut) : null,
        flatRequestRate: pFlat.trim() ? Number(pFlat) : null,
        pricingAvailable: pAvailable,
        effectiveFrom: new Date().toISOString(),
        notes: "Admin configured pricing version",
      }),
    onSuccess: () => {
      setNotice("Effective-dated pricing version saved.");
      queryClient.invalidateQueries({ queryKey: ["admin-pricing"] });
    },
  });

  const createInvoiceMutation = useMutation({
    mutationFn: () =>
      AdminApi.createInvoice({
        provider: invProvider,
        billingPeriod: invPeriod.trim(),
        actualBilledUsd: Number(invAmount),
        invoiceReference: invRef.trim(),
        notes: "Manual invoice reconciliation",
      }),
    onSuccess: () => {
      setInvAmount("");
      setInvRef("");
      setNotice("Invoice reconciliation recorded.");
      queryClient.invalidateQueries({ queryKey: ["admin-invoices"] });
    },
  });

  return (
    <AdminShell
      title="API Usage, Pricing & Cost Controls"
      breadcrumb={[{ label: "API Costs" }]}
    >
      {({ admin }) => {
        if (usageQuery.isLoading) {
          return <LoadingState message="Calculating provider usage and estimates..." />;
        }
        if (usageQuery.isError || !usageQuery.data) {
          return (
            <ErrorState
              message={(usageQuery.error as Error)?.message || "Failed to load usage."}
              onRetry={() => usageQuery.refetch()}
            />
          );
        }

        const u = usageQuery.data;
        const canCostControl = hasPermission(admin, "admin:cost_controls:manage");
        const canPricing = hasPermission(admin, "admin:pricing:manage");

        const chartData = Object.entries(u.byProvider).map(([prov, vals]) => ({
          provider: prov,
          requests: vals.requests,
          costUsd: vals.estimatedCostUsd ?? 0,
        }));

        const pricingCols: DataColumn<ProviderPricingVersionDTO>[] = [
          {
            key: "prov",
            header: "Provider / Model",
            render: (r) => (
              <div>
                <p className="font-semibold text-[#17212A]">
                  {r.provider} · {r.service}
                </p>
                <p className="text-xs text-slate-500">{r.modelOrTier}</p>
              </div>
            ),
          },
          {
            key: "unit",
            header: "Unit & Rates (USD)",
            render: (r) =>
              r.pricingAvailable ? (
                <span className="text-xs text-slate-700">
                  {r.unitType} · in: {r.inputRate ?? "—"} · out:{" "}
                  {r.outputRate ?? "—"} · flat: {r.flatRequestRate ?? "—"}
                </span>
              ) : (
                <StatusBadge label="pricing_unavailable" tone="amber" />
              ),
          },
          {
            key: "eff",
            header: "Effective From",
            render: (r) => (
              <span className="text-xs text-slate-500">
                {r.effectiveFrom.slice(0, 10)}
              </span>
            ),
          },
        ];

        const invoiceCols: DataColumn<ProviderInvoiceReconciliationDTO>[] = [
          {
            key: "period",
            header: "Provider / Period",
            render: (i) => (
              <div>
                <p className="font-semibold text-[#17212A]">
                  {i.provider} · {i.billingPeriod}
                </p>
                <p className="text-xs text-slate-500">{i.invoiceReference}</p>
              </div>
            ),
          },
          {
            key: "actual",
            header: "Actual Billed (USD)",
            render: (i) => (
              <span className="font-semibold text-[#0F3D56]">
                ${i.actualBilledUsd.toFixed(2)}
              </span>
            ),
          },
          {
            key: "est",
            header: "Internal Estimate",
            render: (i) => (
              <span className="text-xs text-slate-600">
                {i.estimatedUsageUsd !== null
                  ? `$${i.estimatedUsageUsd.toFixed(4)}`
                  : "Unavailable"}
              </span>
            ),
          },
          {
            key: "var",
            header: "Variance",
            render: (i) => (
              <span className="text-xs font-medium text-slate-700">
                {i.varianceUsd !== null ? `$${i.varianceUsd.toFixed(4)}` : "—"}
              </span>
            ),
          },
        ];

        return (
          <div className="space-y-6">
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  Estimated Internal Accounting vs Provider Billing
                </p>
                <p className="mt-0.5">{u.disclaimer}</p>
              </div>
            </div>

            {notice && (
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-[#0F3D56]">
                {notice}
              </div>
            )}

            {/* Spend Summary & Kill Switch */}
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="card-surface p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">
                    Daily Estimated Spend (UTC)
                  </span>
                  <DollarSign className="h-4 w-4 text-[#0D9488]" />
                </div>
                <p className="mt-2 text-2xl font-bold text-[#17212A]">
                  ${u.spendTotals.dailySpendUsd.toFixed(4)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Threshold:{" "}
                  {u.costControls.dailyEstimatedSpendLimitUsd !== null
                    ? `$${u.costControls.dailyEstimatedSpendLimitUsd}`
                    : "Unconfigured"}
                </p>
              </div>

              <div className="card-surface p-4">
                <span className="text-xs font-medium text-slate-500">
                  Monthly Estimated Spend (UTC)
                </span>
                <p className="mt-2 text-2xl font-bold text-[#17212A]">
                  ${u.spendTotals.monthlySpendUsd.toFixed(4)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Threshold:{" "}
                  {u.costControls.monthlyEstimatedSpendLimitUsd !== null
                    ? `$${u.costControls.monthlyEstimatedSpendLimitUsd}`
                    : "Unconfigured"}
                </p>
              </div>

              <div className="card-surface flex flex-col justify-between p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">
                    Emergency AI Switch
                  </span>
                  <StatusBadge
                    label={
                      u.costControls.emergencyAiDisabled ? "disabled" : "active"
                    }
                    tone={u.costControls.emergencyAiDisabled ? "red" : "green"}
                  />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Previously generated and offline trips stay accessible when AI is paused.
                </p>
                {canCostControl && (
                  <button
                    type="button"
                    onClick={() =>
                      setEmergencyConfirm({
                        nextState: !u.costControls.emergencyAiDisabled,
                      })
                    }
                    className={`mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white ${
                      u.costControls.emergencyAiDisabled
                        ? "bg-[#0D9488]"
                        : "bg-rose-600"
                    }`}
                  >
                    <AlertOctagon className="h-3.5 w-3.5" />
                    {u.costControls.emergencyAiDisabled
                      ? "Re-enable AI Generation"
                      : "Emergency Disable AI"}
                  </button>
                )}
              </div>
            </div>

            {/* Chart + Cost Controls Form */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="card-surface p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#17212A]">
                    Usage &amp; Cost by Provider
                  </h2>
                  <select
                    value={providerFilter}
                    onChange={(e) => setProviderFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                  >
                    <option value="">All Providers</option>
                    <option value="gemini">gemini</option>
                    <option value="geoapify">geoapify</option>
                    <option value="google_maps">google_maps</option>
                    <option value="open_meteo">open_meteo</option>
                  </select>
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="provider" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="requests" name="Requests" fill="#0F3D56" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card-surface p-5">
                <h2 className="mb-3 text-sm font-semibold text-[#17212A]">
                  Spend Threshold Policy
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-slate-600">
                    Daily Cap (USD)
                    <input
                      type="number"
                      step="0.01"
                      disabled={!canCostControl}
                      value={dailyLimit}
                      onChange={(e) => setDailyLimit(e.target.value)}
                      placeholder="Unset"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    Monthly Cap (USD)
                    <input
                      type="number"
                      step="0.01"
                      disabled={!canCostControl}
                      value={monthlyLimit}
                      onChange={(e) => setMonthlyLimit(e.target.value)}
                      placeholder="Unset"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    Warning Alert % (10-100)
                    <input
                      type="number"
                      disabled={!canCostControl}
                      value={warningPct}
                      onChange={(e) => setWarningPct(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    Exceeded Policy
                    <select
                      disabled={!canCostControl}
                      value={exceededPolicy}
                      onChange={(e) => setExceededPolicy(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="warn_only">warn_only</option>
                      <option value="throttle_ai">throttle_ai</option>
                      <option value="disable_new_generation">
                        disable_new_generation
                      </option>
                    </select>
                  </label>
                </div>
                {canCostControl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateCostControlsMutation.mutate({
                        dailyEstimatedSpendLimitUsd: dailyLimit.trim()
                          ? Number(dailyLimit)
                          : null,
                        monthlyEstimatedSpendLimitUsd: monthlyLimit.trim()
                          ? Number(monthlyLimit)
                          : null,
                        warningThresholdPct: Number(warningPct),
                        exceededPolicy,
                        reason: "Updated cost thresholds via Admin Console",
                      })
                    }
                    className="mt-4 rounded-lg bg-[#0F3D56] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Save Cost Controls
                  </button>
                )}
              </div>
            </div>

            {/* Pricing & Invoices */}
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[#17212A]">
                Effective-Dated Provider Pricing Catalog
              </h2>
              <DataTable
                columns={pricingCols}
                rows={pricingQuery.data ?? []}
                rowKey={(r) => r.pricingId}
              />

              {canPricing && (
                <div className="card-surface p-4">
                  <p className="mb-2 text-xs font-semibold text-slate-600">
                    Add Effective-Dated Pricing Version
                  </p>
                  <div className="grid gap-2 sm:grid-cols-7">
                    <select
                      value={pProvider}
                      onChange={(e) =>
                        setPProvider(e.target.value as TrackedProviderName)
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="gemini">gemini</option>
                      <option value="geoapify">geoapify</option>
                      <option value="google_maps">google_maps</option>
                      <option value="open_meteo">open_meteo</option>
                    </select>
                    <select
                      value={pService}
                      onChange={(e) =>
                        setPService(e.target.value as TrackedServiceCategory)
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="ai">ai</option>
                      <option value="maps">maps</option>
                      <option value="geocoding">geocoding</option>
                      <option value="routing">routing</option>
                      <option value="weather">weather</option>
                    </select>
                    <input
                      value={pModel}
                      onChange={(e) => setPModel(e.target.value)}
                      placeholder="Model / Tier"
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={pUnit}
                      onChange={(e) =>
                        setPUnit(e.target.value as typeof pUnit)
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="per_1m_tokens">per_1m_tokens</option>
                      <option value="per_1k_requests">per_1k_requests</option>
                      <option value="per_request">per_request</option>
                    </select>
                    <input
                      value={pIn}
                      onChange={(e) => setPIn(e.target.value)}
                      placeholder="Input rate"
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      value={pOut}
                      onChange={(e) => setPOut(e.target.value)}
                      placeholder="Output rate"
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      value={pFlat}
                      onChange={(e) => setPFlat(e.target.value)}
                      placeholder="Flat request rate"
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={pAvailable}
                        onChange={(e) => setPAvailable(e.target.checked)}
                      />
                      Pricing verified and available
                    </label>
                    <button
                      type="button"
                      onClick={() => createPricingMutation.mutate()}
                      className="rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Add Pricing Version
                    </button>
                  </div>
                </div>
              )}

              <h2 className="pt-2 text-sm font-semibold text-[#17212A]">
                Actual Invoice Reconciliation
              </h2>
              <DataTable
                columns={invoiceCols}
                rows={invoicesQuery.data ?? []}
                rowKey={(i) => i.reconciliationId}
                emptyMessage="No reconciled provider invoices recorded yet."
              />

              {canPricing && (
                <div className="card-surface flex flex-wrap items-center gap-2 p-4">
                  <select
                    value={invProvider}
                    onChange={(e) =>
                      setInvProvider(e.target.value as TrackedProviderName)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="gemini">gemini</option>
                    <option value="geoapify">geoapify</option>
                    <option value="google_maps">google_maps</option>
                  </select>
                  <input
                    value={invPeriod}
                    onChange={(e) => setInvPeriod(e.target.value)}
                    placeholder="YYYY-MM"
                    className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={invAmount}
                    onChange={(e) => setInvAmount(e.target.value)}
                    placeholder="Actual USD"
                    className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={invRef}
                    onChange={(e) => setInvRef(e.target.value)}
                    placeholder="Invoice Reference #"
                    className="min-w-[160px] flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={!invAmount || invRef.trim().length < 2}
                    onClick={() => createInvoiceMutation.mutate()}
                    className="rounded-lg bg-[#0F3D56] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Record Invoice
                  </button>
                </div>
              )}
            </div>

            <ConfirmDialog
              open={Boolean(emergencyConfirm)}
              title={
                emergencyConfirm?.nextState
                  ? "Activate Emergency AI Disable Switch?"
                  : "Re-enable AI Generation?"
              }
              description={
                emergencyConfirm?.nextState
                  ? "New AI generation and assistant requests will be rejected cleanly while existing saved and offline trips remain intact."
                  : "Normal AI generation and assistant endpoints will resume subject to configured thresholds."
              }
              confirmLabel={
                emergencyConfirm?.nextState ? "Disable AI Now" : "Re-enable AI"
              }
              danger={Boolean(emergencyConfirm?.nextState)}
              requireReason
              isSubmitting={updateCostControlsMutation.isPending}
              onCancel={() => setEmergencyConfirm(null)}
              onConfirm={async (reason) => {
                if (!emergencyConfirm) return;
                await updateCostControlsMutation.mutateAsync({
                  emergencyAiDisabled: emergencyConfirm.nextState,
                  emergencyDisableReason: emergencyConfirm.nextState
                    ? reason
                    : null,
                  reason,
                });
              }}
            />
          </div>
        );
      }}
    </AdminShell>
  );
}
