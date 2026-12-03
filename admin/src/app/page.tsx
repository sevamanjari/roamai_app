"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bot,
  Compass,
  DollarSign,
  LifeBuoy,
  Sparkles,
  Users,
} from "lucide-react";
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
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, hasPermission } from "@/lib/apiClient";

export default function AdminDashboardPage() {
  const [rangeDays, setRangeDays] = useState(30);

  const dashboardQuery = useQuery({
    queryKey: ["admin-dashboard", rangeDays],
    queryFn: () => AdminApi.getDashboard(rangeDays),
  });

  const analyticsQuery = useQuery({
    queryKey: ["admin-analytics", rangeDays],
    queryFn: () => AdminApi.getAnalytics(rangeDays),
  });

  return (
    <AdminShell title="Operations Overview" breadcrumb={[{ label: "Overview" }]}>
      {({ admin }) => {
        if (dashboardQuery.isLoading) {
          return <LoadingState message="Aggregating operational metrics..." />;
        }
        if (dashboardQuery.isError || !dashboardQuery.data) {
          return (
            <ErrorState
              message={
                (dashboardQuery.error as Error)?.message ||
                "Failed to load dashboard metrics."
              }
              onRetry={() => dashboardQuery.refetch()}
            />
          );
        }

        const m = dashboardQuery.data;
        const analytics = analyticsQuery.data;

        return (
          <div className="space-y-6">
            {/* Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                Real-time operational overview across registered users, itineraries, AI workloads, and infrastructure.
              </p>
              <div className="flex items-center gap-2">
                {[7, 30, 90].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setRangeDays(days)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      rangeDays === days
                        ? "border-[#0F3D56] bg-[#0F3D56] text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Last {days}d
                  </button>
                ))}
              </div>
            </div>

            {/* KPI Grid */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Total Registered Users"
                value={m.users.totalRegistered.toLocaleString()}
                sub={`+${m.users.newRegistrations} in last ${m.rangeDays}d`}
                icon={<Users className="h-4 w-4 text-[#0F3D56]" />}
              />
              <KpiCard
                label="DAU / MAU (Opted-in)"
                value={
                  m.users.dailyActiveUsers !== null
                    ? `${m.users.dailyActiveUsers} / ${m.users.monthlyActiveUsers}`
                    : "Unavailable"
                }
                sub={m.users.activeUsersSourceNote}
                icon={<Activity className="h-4 w-4 text-[#0D9488]" />}
              />
              <KpiCard
                label="Generated Itineraries"
                value={m.trips.totalGenerated.toLocaleString()}
                sub={`${m.trips.successfulGenerations} succeeded · ${m.trips.failedGenerations} failed`}
                icon={<Compass className="h-4 w-4 text-[#0F3D56]" />}
              />
              <KpiCard
                label="Trip Lifecycle Breakdown"
                value={`${m.trips.ongoingTrips} ongoing`}
                sub={`${m.trips.upcomingTrips} planned · ${m.trips.completedTrips} completed`}
                icon={<Sparkles className="h-4 w-4 text-[#0D9488]" />}
              />
              <KpiCard
                label="AI Request Volume"
                value={m.operations.aiRequestVolume.toLocaleString()}
                sub={`Window: ${m.rangeDays} days`}
                icon={<Bot className="h-4 w-4 text-[#7C3AED]" />}
              />
              <KpiCard
                label="Estimated API Spend"
                value={
                  m.operations.estimatedApiSpendUsd !== null
                    ? `$${m.operations.estimatedApiSpendUsd.toFixed(4)}`
                    : "Unavailable"
                }
                sub="Internal estimate (not invoice)"
                icon={<DollarSign className="h-4 w-4 text-[#F4A261]" />}
              />
              <KpiCard
                label="Pending Support Tickets"
                value={m.operations.pendingSupportTickets.toLocaleString()}
                sub="Open / in-review / awaiting user"
                icon={<LifeBuoy className="h-4 w-4 text-[#0F3D56]" />}
              />
              <KpiCard
                label="Background Job Queue"
                value={`${m.operations.jobsByStatus.queued ?? 0} queued`}
                sub={`${m.operations.jobsByStatus.failed ?? 0} failed · ${m.operations.jobsByStatus.completed ?? 0} completed`}
                icon={<Activity className="h-4 w-4 text-[#0D9488]" />}
              />
            </div>

            {/* Charts Row */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="card-surface p-5">
                <h2 className="text-sm font-semibold text-[#17212A]">
                  Registrations &amp; Itinerary Generations ({m.rangeDays}d)
                </h2>
                <p className="mb-4 text-xs text-slate-500">
                  Daily UTC buckets built directly from persisted account and trip records.
                </p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={m.series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        tickFormatter={(v) => String(v).slice(5)}
                      />
                      <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="registrations" name="New Users" fill="#0F3D56" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="generations" name="Itineraries" fill="#0D9488" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card-surface p-5">
                <h2 className="text-sm font-semibold text-[#17212A]">
                  AI Request Volume ({m.rangeDays}d)
                </h2>
                <p className="mb-4 text-xs text-slate-500">
                  Combined AI discovery, generation, and assistant telemetry per UTC day.
                </p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={m.series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        tickFormatter={(v) => String(v).slice(5)}
                      />
                      <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="aiRequests" name="AI Requests" fill="#7C3AED" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Service Health & Conversion Funnel */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="card-surface p-5">
                <h2 className="mb-3 text-sm font-semibold text-[#17212A]">
                  Service Health Summary
                </h2>
                <div className="divide-y divide-slate-100">
                  {m.serviceHealth.map((svc) => (
                    <div
                      key={svc.serviceKey}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#17212A]">
                          {svc.displayName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {svc.sanitizedDetail}
                        </p>
                      </div>
                      <StatusBadge label={svc.status} />
                    </div>
                  ))}
                </div>
              </div>

              <div className="card-surface p-5">
                <h2 className="mb-1 text-sm font-semibold text-[#17212A]">
                  Product Funnel &amp; Metric Definitions
                </h2>
                {hasPermission(admin, "admin:analytics:read") && analytics ? (
                  <div className="mt-3 space-y-2.5">
                    {analytics.totalEvents === 0 && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        Event-level funnel metrics are unavailable until users opt in to analytics collection.
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                      <FunnelPill label="Opt-In Events" value={analytics.totalEvents} />
                      <FunnelPill label="Tracked Users" value={analytics.uniqueTrackedUsers} />
                      <FunnelPill label="Itineraries Generated" value={analytics.countsByEvent.itinerary_generated ?? m.trips.totalGenerated} />
                      <FunnelPill label="Trips Saved" value={analytics.countsByEvent.trip_saved ?? 0} />
                      <FunnelPill label="PDF Exports" value={analytics.countsByEvent.pdf_exported ?? 0} />
                      <FunnelPill label="Trips Shared" value={analytics.countsByEvent.trip_shared ?? 0} />
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    Analytics funnel unavailable for current role or loading.
                  </p>
                )}

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Documented Metric Definitions
                  </p>
                  <dl className="space-y-1.5 text-xs text-slate-600">
                    {Object.entries(m.metricDefinitions).map(([k, desc]) => (
                      <div key={k}>
                        <dt className="inline font-semibold text-[#17212A]">{k}: </dt>
                        <dd className="inline">{desc}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </div>
          </div>
        );
      }}
    </AdminShell>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="card-surface p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F5F8FA]">
          {icon}
        </div>
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight text-[#17212A]">
        {value}
      </p>
      <p className="mt-1 truncate text-xs text-slate-500">{sub}</p>
    </div>
  );
}

function FunnelPill({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-[#F5F8FA] p-2.5">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="text-base font-bold text-[#0F3D56]">{value}</p>
    </div>
  );
}
