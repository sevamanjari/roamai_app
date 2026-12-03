"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Star, Upload, X } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { ErrorState, LoadingState } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { AdminApi, AdminApiError, hasPermission } from "@/lib/apiClient";
import type {
  DestinationContentDTO,
  DestinationContentStatus,
} from "@/lib/types";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export default function AdminDestinationsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [editing, setEditing] = useState<DestinationContentDTO | "new" | null>(
    null
  );
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [citiesCsv, setCitiesCsv] = useState("");
  const [stateOrRegion, setStateOrRegion] = useState("");
  const [region, setRegion] = useState("North India");
  const [shortDescription, setShortDescription] = useState("");
  const [categoriesCsv, setCategoriesCsv] = useState("Mountains, Adventure");
  const [selectedMonths, setSelectedMonths] = useState<string[]>([
    "Oct",
    "Nov",
    "Mar",
  ]);
  const [minDays, setMinDays] = useState(3);
  const [maxDays, setMaxDays] = useState(5);
  const [lat, setLat] = useState("32.2396");
  const [lng, setLng] = useState("77.1887");
  const [attractionsCsv, setAttractionsCsv] = useState("");
  const [considerationsCsv, setConsiderationsCsv] = useState("");
  const [sourcesCsv, setSourcesCsv] = useState("");
  const [isFeatured, setIsFeatured] = useState(false);
  const [displayPriority, setDisplayPriority] = useState(100);
  const [rightsAttribution, setRightsAttribution] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const destinationsQuery = useQuery({
    queryKey: ["admin-destinations", statusFilter, search],
    queryFn: () =>
      AdminApi.listDestinations({
        status: (statusFilter || undefined) as
          | DestinationContentStatus
          | undefined,
        search: search || undefined,
      }),
  });

  const openEditor = (dest: DestinationContentDTO | "new") => {
    setFormError(null);
    setRightsConfirmed(false);
    setRightsAttribution("");
    if (dest === "new") {
      setName("");
      setCitiesCsv("");
      setStateOrRegion("");
      setRegion("North India");
      setShortDescription("");
      setCategoriesCsv("Mountains");
      setSelectedMonths(["Oct", "Nov"]);
      setMinDays(3);
      setMaxDays(5);
      setLat("");
      setLng("");
      setAttractionsCsv("");
      setConsiderationsCsv("");
      setSourcesCsv("");
      setIsFeatured(false);
      setDisplayPriority(100);
    } else {
      setName(dest.name);
      setCitiesCsv(dest.cities.join(", "));
      setStateOrRegion(dest.stateOrRegion);
      setRegion(dest.region);
      setShortDescription(dest.shortDescription);
      setCategoriesCsv(dest.categories.join(", "));
      setSelectedMonths(dest.recommendedMonths);
      setMinDays(dest.recommendedDuration.minDays);
      setMaxDays(dest.recommendedDuration.maxDays);
      setLat(String(dest.coordinates.latitude));
      setLng(String(dest.coordinates.longitude));
      setAttractionsCsv(dest.majorAttractions.join(", "));
      setConsiderationsCsv(dest.travelConsiderations.join(", "));
      setSourcesCsv(dest.informationSources.join(", "));
      setIsFeatured(dest.isFeatured);
      setDisplayPriority(dest.displayPriority);
      setRightsAttribution(dest.imageAttribution ?? "");
    }
    setEditing(dest);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedLat = Number(lat);
      const parsedLng = Number(lng);
      if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
        throw new Error(
          "Verified latitude and longitude coordinates are required."
        );
      }
      const payload = {
        name: name.trim(),
        cities: citiesCsv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        stateOrRegion: stateOrRegion.trim(),
        region: region.trim(),
        country: "India",
        shortDescription: shortDescription.trim(),
        categories: categoriesCsv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        recommendedMonths: selectedMonths,
        recommendedDuration: {
          minDays,
          maxDays,
          label: `${minDays}-${maxDays} Days`,
        },
        coordinates: { latitude: parsedLat, longitude: parsedLng },
        majorAttractions: attractionsCsv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        travelConsiderations: considerationsCsv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        informationSources: sourcesCsv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        isFeatured,
        displayPriority,
        verifiedAt: new Date().toISOString(),
      };
      if (editing === "new") {
        return AdminApi.createDestination(payload);
      }
      return AdminApi.updateDestination(
        (editing as DestinationContentDTO).id,
        payload
      );
    },
    onSuccess: () => {
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ["admin-destinations"] });
    },
    onError: (err) => {
      setFormError(
        err instanceof AdminApiError || err instanceof Error
          ? err.message
          : "Failed to save destination."
      );
    },
  });

  const statusMutation = useMutation({
    mutationFn: (vars: { id: string; status: DestinationContentStatus }) =>
      AdminApi.updateDestinationStatus(vars.id, vars.status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-destinations"] });
    },
  });

  const handleImageFile = async (
    destId: string,
    file: File | undefined
  ) => {
    if (!file) return;
    if (!rightsConfirmed || rightsAttribution.trim().length < 3) {
      setFormError(
        "Confirm image usage rights and enter an attribution credit before uploading."
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      const mimeType =
        file.type === "image/png" || file.type === "image/webp"
          ? file.type
          : "image/jpeg";
      try {
        await AdminApi.uploadDestinationImage(destId, {
          mimeType,
          base64Data: base64,
          attribution: rightsAttribution.trim(),
          rightsConfirmed: true,
        });
        queryClient.invalidateQueries({ queryKey: ["admin-destinations"] });
        setEditing(null);
      } catch (err) {
        setFormError(
          err instanceof AdminApiError ? err.message : "Image upload failed."
        );
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <AdminShell
      title="Destination Content CMS"
      breadcrumb={[{ label: "Destinations" }]}
    >
      {({ admin }) => {
        const canWrite = hasPermission(admin, "admin:destinations:write");
        const canPublish = hasPermission(admin, "admin:destinations:publish");

        const cols: DataColumn<DestinationContentDTO>[] = [
          {
            key: "name",
            header: "Destination",
            render: (d) => (
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-[#17212A]">{d.name}</span>
                  {d.isFeatured && (
                    <Star className="h-3.5 w-3.5 fill-[#F4A261] text-[#F4A261]" />
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {d.stateOrRegion} · {d.region} · Priority {d.displayPriority}
                </p>
                <p className="font-mono text-[11px] text-slate-400">
                  {d.id} · v{d.version} · {d.coordinates.latitude.toFixed(3)},{" "}
                  {d.coordinates.longitude.toFixed(3)}
                </p>
              </div>
            ),
          },
          {
            key: "status",
            header: "Workflow",
            render: (d) => <StatusBadge label={d.status} />,
          },
          {
            key: "categories",
            header: "Categories",
            render: (d) => (
              <div className="flex flex-wrap gap-1">
                {d.categories.map((c) => (
                  <span
                    key={c}
                    className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                  >
                    {c}
                  </span>
                ))}
              </div>
            ),
          },
          {
            key: "verified",
            header: "Content Verified",
            render: (d) => (
              <span className="text-xs text-slate-500">
                {d.verifiedAt ? d.verifiedAt.slice(0, 10) : "Unverified"}
              </span>
            ),
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            render: (d) => (
              <div className="flex flex-wrap justify-end gap-1.5">
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => openEditor(d)}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#0F3D56] hover:bg-slate-50"
                  >
                    Edit
                  </button>
                )}
                {canPublish && d.status !== "published" && (
                  <button
                    type="button"
                    onClick={() =>
                      statusMutation.mutate({ id: d.id, status: "published" })
                    }
                    className="rounded-md bg-[#0D9488] px-2.5 py-1 text-xs font-medium text-white"
                  >
                    Publish
                  </button>
                )}
                {canPublish && d.status === "published" && (
                  <button
                    type="button"
                    onClick={() =>
                      statusMutation.mutate({ id: d.id, status: "draft" })
                    }
                    className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800"
                  >
                    Unpublish
                  </button>
                )}
                {canPublish && d.status !== "archived" && (
                  <button
                    type="button"
                    onClick={() =>
                      statusMutation.mutate({ id: d.id, status: "archived" })
                    }
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600"
                  >
                    Archive
                  </button>
                )}
              </div>
            ),
          },
        ];

        return (
          <div className="space-y-4">
            <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex flex-1 flex-wrap items-center gap-3">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter destinations by name, state, or ID..."
                    className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                >
                  <option value="">All Workflow States</option>
                  <option value="published">Published (Live in Explore)</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => openEditor("new")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D56] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0A2B3D]"
                >
                  <Plus className="h-4 w-4" />
                  New Destination
                </button>
              )}
            </div>

            {destinationsQuery.isLoading ? (
              <LoadingState message="Loading curated destination catalogue..." />
            ) : destinationsQuery.isError ? (
              <ErrorState
                message={(destinationsQuery.error as Error).message}
                onRetry={() => destinationsQuery.refetch()}
              />
            ) : (
              <DataTable
                columns={cols}
                rows={destinationsQuery.data ?? []}
                rowKey={(d) => d.id}
              />
            )}

            {/* Create / Edit Modal */}
            {editing && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17212A]/45 p-4">
                <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <h2 className="text-base font-bold text-[#17212A]">
                      {editing === "new"
                        ? "Create Destination (Draft)"
                        : `Edit Destination: ${editing.name}`}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {formError && (
                    <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                      {formError}
                    </div>
                  )}

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Field label="Name *">
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="input-base"
                      />
                    </Field>
                    <Field label="Cities (comma-separated) *">
                      <input
                        value={citiesCsv}
                        onChange={(e) => setCitiesCsv(e.target.value)}
                        className="input-base"
                      />
                    </Field>
                    <Field label="State / Sub-region *">
                      <input
                        value={stateOrRegion}
                        onChange={(e) => setStateOrRegion(e.target.value)}
                        className="input-base"
                      />
                    </Field>
                    <Field label="Region *">
                      <input
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                        className="input-base"
                      />
                    </Field>
                    <Field label="Verified Latitude *">
                      <input
                        value={lat}
                        onChange={(e) => setLat(e.target.value)}
                        placeholder="e.g. 32.2396"
                        className="input-base"
                      />
                    </Field>
                    <Field label="Verified Longitude *">
                      <input
                        value={lng}
                        onChange={(e) => setLng(e.target.value)}
                        placeholder="e.g. 77.1887"
                        className="input-base"
                      />
                    </Field>
                    <Field label="Min Days">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={minDays}
                        onChange={(e) => setMinDays(Number(e.target.value))}
                        className="input-base"
                      />
                    </Field>
                    <Field label="Max Days">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={maxDays}
                        onChange={(e) => setMaxDays(Number(e.target.value))}
                        className="input-base"
                      />
                    </Field>
                    <Field label="Categories (comma-separated) *">
                      <input
                        value={categoriesCsv}
                        onChange={(e) => setCategoriesCsv(e.target.value)}
                        className="input-base"
                      />
                    </Field>
                    <Field label="Display Priority (lower = earlier)">
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={displayPriority}
                        onChange={(e) =>
                          setDisplayPriority(Number(e.target.value))
                        }
                        className="input-base"
                      />
                    </Field>
                  </div>

                  <div className="mt-3 space-y-3">
                    <Field label="Short Description *">
                      <textarea
                        rows={2}
                        value={shortDescription}
                        onChange={(e) => setShortDescription(e.target.value)}
                        className="input-base"
                      />
                    </Field>

                    <div>
                      <span className="mb-1 block text-xs font-medium text-slate-700">
                        Recommended Travel Months *
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {MONTHS.map((m) => {
                          const active = selectedMonths.includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() =>
                                setSelectedMonths((cur) =>
                                  active
                                    ? cur.filter((x) => x !== m)
                                    : [...cur, m]
                                )
                              }
                              className={`rounded-md border px-2 py-1 text-xs font-medium ${
                                active
                                  ? "border-[#0D9488] bg-[#0D9488] text-white"
                                  : "border-slate-200 text-slate-600"
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <Field label="Major Attractions (comma-separated) *">
                      <input
                        value={attractionsCsv}
                        onChange={(e) => setAttractionsCsv(e.target.value)}
                        className="input-base"
                      />
                    </Field>
                    <Field label="Verified Travel Considerations">
                      <input
                        value={considerationsCsv}
                        onChange={(e) => setConsiderationsCsv(e.target.value)}
                        className="input-base"
                      />
                    </Field>
                    <Field label="Information Sources">
                      <input
                        value={sourcesCsv}
                        onChange={(e) => setSourcesCsv(e.target.value)}
                        className="input-base"
                      />
                    </Field>

                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={isFeatured}
                        onChange={(e) => setIsFeatured(e.target.checked)}
                      />
                      Feature this destination on Explore
                    </label>

                    {editing !== "new" && (
                      <div className="rounded-xl border border-slate-200 bg-[#F5F8FA] p-3.5">
                        <p className="text-xs font-semibold text-[#0F3D56]">
                          Destination Cover Image Upload (JPEG / PNG / WebP)
                        </p>
                        <input
                          type="text"
                          value={rightsAttribution}
                          onChange={(e) => setRightsAttribution(e.target.value)}
                          placeholder="Attribution credit / license (min 3 chars)"
                          className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                        <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={rightsConfirmed}
                            onChange={(e) =>
                              setRightsConfirmed(e.target.checked)
                            }
                          />
                          I confirm RoamAI holds verified usage rights for this image.
                        </label>
                        <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F3D56]">
                          <Upload className="h-3.5 w-3.5" />
                          <span>Select &amp; Upload Image</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) =>
                              handleImageFile(editing.id, e.target.files?.[0])
                            }
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saveMutation.isPending}
                      onClick={() => saveMutation.mutate()}
                      className="rounded-lg bg-[#0F3D56] px-4 py-2 text-xs font-semibold text-white"
                    >
                      {saveMutation.isPending
                        ? "Saving..."
                        : editing === "new"
                          ? "Create Draft"
                          : "Save Changes"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <style jsx>{`
              .input-base {
                width: 100%;
                border-radius: 0.5rem;
                border: 1px solid #cbd5e1;
                padding: 0.45rem 0.7rem;
                font-size: 0.85rem;
              }
            `}</style>
          </div>
        );
      }}
    </AdminShell>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-slate-700">
        {label}
      </label>
      {children}
    </div>
  );
}
