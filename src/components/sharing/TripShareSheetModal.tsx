import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import {
  X,
  Link2,
  FileDown,
  MessageSquare,
  CheckSquare,
  Square,
  Copy,
  Share2,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Trash2,
  Eye,
  Lock,
} from "lucide-react-native";
import AppButton from "../AppButton";
import SurfaceCard from "../SurfaceCard";
import type {
  CreateTripShareResponseDTO,
  ItineraryRouteDTO,
  PdfExportFormat,
  ShareExpirationDays,
  ShareSectionKey,
  StoredItineraryDTO,
  TripFinanceSnapshotDTO,
  TripShareSummaryDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";
import {
  DEFAULT_SHARE_SECTIONS,
  SHARE_SECTION_DEFINITIONS,
  buildPlainTextShareSummary,
} from "../../utils/tripShareBuilders";
import { getEffectiveTripTitle } from "../../utils/itineraryHelpers";
import { ShareService } from "../../services/shareService";
import {
  PdfExportService,
  type GeneratedPdfArtifact,
} from "../../services/pdfExportService";
import { useTheme } from "../../theme";

export type ShareSheetFormat = "link" | "pdf" | "text";

interface TripShareSheetModalProps {
  visible: boolean;
  record: StoredItineraryDTO;
  route?: ItineraryRouteDTO | null;
  finance?: TripFinanceSnapshotDTO | null;
  localCoverUri?: string | null;
  isOfflineSnapshot?: boolean;
  isOutdated?: boolean;
  isOnline?: boolean;
  user?: AuthUser | null;
  initialFormat?: ShareSheetFormat;
  onClose: () => void;
}

const EXPIRATION_OPTIONS: { value: ShareExpirationDays; label: string }[] = [
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days (Default)" },
  { value: 90, label: "90 days" },
  { value: null, label: "No expiry" },
];

export default function TripShareSheetModal({
  visible,
  record,
  route = null,
  finance = null,
  localCoverUri = null,
  isOfflineSnapshot = false,
  isOutdated = false,
  isOnline = true,
  user = null,
  initialFormat = "link",
  onClose,
}: TripShareSheetModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [format, setFormat] = useState<ShareSheetFormat>(
    !isOnline && initialFormat === "link" ? "pdf" : initialFormat
  );
  const [selectedSections, setSelectedSections] = useState<ShareSectionKey[]>(
    () => [...DEFAULT_SHARE_SECTIONS]
  );
  const [expirationDays, setExpirationDays] =
    useState<ShareExpirationDays>(30);

  // Web link state
  const [shares, setShares] = useState<TripShareSummaryDTO[]>([]);
  const [isLoadingShares, setIsLoadingShares] = useState(false);
  const [isCreatingLink, setIsCreatingLink] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [latestCreated, setLatestCreated] =
    useState<CreateTripShareResponseDTO | null>(null);
  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);

  // PDF state
  const [pdfFormat, setPdfFormat] = useState<PdfExportFormat>("detailed");
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfArtifact, setPdfArtifact] = useState<GeneratedPdfArtifact | null>(
    null
  );

  // Errors & native text status
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadExistingShares = useCallback(async () => {
    if (!isOnline) return;
    setIsLoadingShares(true);
    try {
      const list = await ShareService.listShares(record.id, user);
      setShares(list);
    } catch {
      // Non-fatal; offline or unavailable share history handled gracefully
    } finally {
      setIsLoadingShares(false);
    }
  }, [isOnline, record.id, user]);

  useEffect(() => {
    if (!visible) return;
    Promise.resolve().then(() => {
      setErrorMsg(null);
      setCopiedBanner(null);
      setFormat(!isOnline && initialFormat === "link" ? "pdf" : initialFormat);
      loadExistingShares();
    });
  }, [initialFormat, isOnline, loadExistingShares, visible]);

  const toggleSection = (key: ShareSectionKey) => {
    setErrorMsg(null);
    setPdfArtifact(null);
    setSelectedSections((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev; // Keep at least one section selected
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const title = getEffectiveTripTitle(record);
  const latestShareUrl = latestCreated
    ? ShareService.buildPublicShareUrl(latestCreated.sharePath)
    : undefined;

  const plainTextPreview = useMemo(
    () =>
      buildPlainTextShareSummary({
        record,
        selectedSections,
        route,
        finance,
        shareUrl: latestShareUrl,
      }),
    [finance, latestShareUrl, record, route, selectedSections]
  );

  const handleCreateLink = async () => {
    if (!isOnline) {
      setErrorMsg(
        "Creating a new share link requires an internet connection. Use PDF Export or Plain Text offline."
      );
      return;
    }
    setIsCreatingLink(true);
    setErrorMsg(null);
    try {
      const created = await ShareService.createShareLink(
        record.id,
        {
          selectedSections,
          expirationDays,
        },
        user
      );
      setLatestCreated(created);
      setShares((prev) => [created.share, ...prev]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to create sharing link."
      );
    } finally {
      setIsCreatingLink(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    await ShareService.copyToClipboard(url);
    setCopiedBanner("Share link copied to clipboard.");
    setTimeout(() => setCopiedBanner(null), 2500);
  };

  const handleRevoke = async (shareId: string) => {
    setRevokingId(shareId);
    setErrorMsg(null);
    try {
      const updated = await ShareService.revokeShare(record.id, shareId, user);
      setShares((prev) =>
        prev.map((item) => (item.shareId === shareId ? updated : item))
      );
      if (latestCreated?.share.shareId === shareId) {
        setLatestCreated(null);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to revoke share link."
      );
    } finally {
      setRevokingId(null);
    }
  };

  const handleGeneratePdf = async () => {
    setIsGeneratingPdf(true);
    setErrorMsg(null);
    try {
      const artifact = await PdfExportService.generatePdfFile({
        record,
        format: pdfFormat,
        selectedSections,
        route,
        finance,
        localCoverUri,
        isOfflineSnapshot,
        isOutdated,
      });
      setPdfArtifact(artifact);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to generate PDF document."
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSharePdf = async () => {
    if (!pdfArtifact) return;
    setErrorMsg(null);
    try {
      await PdfExportService.sharePdf(pdfArtifact);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to share PDF file."
      );
    }
  };

  const handlePreviewPdf = async () => {
    if (!pdfArtifact) return;
    setErrorMsg(null);
    try {
      await PdfExportService.previewPdf(pdfArtifact);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to preview PDF file."
      );
    }
  };

  const handleShareTextNative = async () => {
    setErrorMsg(null);
    try {
      await ShareService.shareTextNatively({
        title: `${title} — Itinerary`,
        message: plainTextPreview,
        url: latestShareUrl,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to open share sheet."
      );
    }
  };

  const handleCopyText = async () => {
    await ShareService.copyToClipboard(plainTextPreview);
    setCopiedBanner("Itinerary summary copied to clipboard.");
    setTimeout(() => setCopiedBanner(null), 2500);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.background,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              maxWidth: sizes.contentMaxWidth,
              width: "100%",
              alignSelf: "center",
            },
          ]}
        >
          {/* Sheet Header */}
          <View
            style={[
              styles.header,
              {
                backgroundColor: colors.surface,
                borderBottomColor: colors.border,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={[typography.h3, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                Share &amp; Export Trip
              </Text>
              <Text
                style={[typography.caption, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {title} · v{record.itineraryVersion ?? 1}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close share sheet"
              style={styles.closeBtn}
            >
              <X size={sizes.icon.md} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{
              padding: spacing.md,
              paddingBottom: spacing.xl,
              gap: spacing.md,
            }}
            showsVerticalScrollIndicator={false}
          >
            {/* Three Format Switcher */}
            <View
              style={[
                styles.formatBar,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radius.button,
                  padding: 4,
                },
              ]}
            >
              {(
                [
                  { key: "link", label: "Web Link", Icon: Link2 },
                  { key: "pdf", label: "PDF", Icon: FileDown },
                  { key: "text", label: "Text", Icon: MessageSquare },
                ] as const
              ).map(({ key, label, Icon }) => {
                const active = format === key;
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => setFormat(key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.formatTab,
                      {
                        minHeight: sizes.touchTargetMin,
                        borderRadius: radius.sm,
                        backgroundColor: active
                          ? colors.primary
                          : "transparent",
                      },
                    ]}
                  >
                    <Icon
                      size={15}
                      color={active ? colors.onPrimary : colors.textSecondary}
                    />
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: active
                            ? colors.onPrimary
                            : colors.textSecondary,
                          fontWeight: active ? "700" : "500",
                        },
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {errorMsg && (
              <View
                style={[
                  styles.banner,
                  {
                    backgroundColor: colors.errorSoft,
                    borderRadius: radius.md,
                    padding: spacing.sm,
                  },
                ]}
              >
                <AlertCircle size={16} color={colors.error} />
                <Text
                  style={[
                    typography.caption,
                    { color: colors.error, flex: 1 },
                  ]}
                >
                  {errorMsg}
                </Text>
              </View>
            )}

            {copiedBanner && (
              <View
                style={[
                  styles.banner,
                  {
                    backgroundColor: colors.successSoft,
                    borderRadius: radius.md,
                    padding: spacing.sm,
                  },
                ]}
              >
                <ShieldCheck size={16} color={colors.success} />
                <Text
                  style={[
                    typography.caption,
                    { color: colors.success, flex: 1 },
                  ]}
                >
                  {copiedBanner}
                </Text>
              </View>
            )}

            {/* Shared Section Selection */}
            <SurfaceCard style={{ gap: spacing.xs }}>
              <View style={styles.sectionTitleRow}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  Choose Sections to Include
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {selectedSections.length} selected
                </Text>
              </View>
              <Text
                style={[typography.caption, { color: colors.textSecondary }]}
              >
                Account info, participant balances, and settlement histories are
                never shared.
              </Text>

              {SHARE_SECTION_DEFINITIONS.map((sec) => {
                const checked = selectedSections.includes(sec.key);
                return (
                  <TouchableOpacity
                    key={sec.key}
                    onPress={() => toggleSection(sec.key)}
                    activeOpacity={0.75}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    style={[
                      styles.checkRow,
                      {
                        minHeight: sizes.touchTargetMin,
                        borderTopColor: colors.divider,
                      },
                    ]}
                  >
                    {checked ? (
                      <CheckSquare size={20} color={colors.primary} />
                    ) : (
                      <Square size={20} color={colors.textMuted} />
                    )}
                    <View style={{ flex: 1 }}>
                      <View style={styles.secLabelRow}>
                        <Text
                          style={[
                            typography.label,
                            { color: colors.textPrimary },
                          ]}
                        >
                          {sec.label}
                        </Text>
                        {sec.privateByDefault && (
                          <View
                            style={[
                              styles.privTag,
                              {
                                backgroundColor: colors.warningSoft,
                                borderRadius: radius.pill,
                              },
                            ]}
                          >
                            <Lock size={10} color={colors.warning} />
                            <Text
                              style={[
                                typography.caption,
                                { color: colors.warning, fontSize: 10 },
                              ]}
                            >
                              Private by default
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text
                        style={[
                          typography.caption,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {sec.description}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </SurfaceCard>

            {/* FORMAT 1: SHAREABLE WEB LINK */}
            {format === "link" && (
              <View style={{ gap: spacing.md }}>
                <SurfaceCard style={{ gap: spacing.sm }}>
                  <Text
                    style={[typography.label, { color: colors.textPrimary }]}
                  >
                    Create Read-Only Snapshot Link
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Snapshots freeze the selected sections at v
                    {record.itineraryVersion ?? 1}. Later private edits are not
                    exposed through older links.
                  </Text>

                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textPrimary, fontWeight: "600" },
                    ]}
                  >
                    Link Expiration
                  </Text>
                  <View style={styles.chipWrap}>
                    {EXPIRATION_OPTIONS.map((opt) => {
                      const active = expirationDays === opt.value;
                      return (
                        <TouchableOpacity
                          key={String(opt.value)}
                          onPress={() => setExpirationDays(opt.value)}
                          style={[
                            styles.optChip,
                            {
                              borderRadius: radius.pill,
                              backgroundColor: active
                                ? colors.primarySoft
                                : colors.surfaceMuted,
                              borderColor: active
                                ? colors.primary
                                : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              typography.caption,
                              {
                                color: active
                                  ? colors.primary
                                  : colors.textSecondary,
                                fontWeight: active ? "700" : "500",
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <AppButton
                    title={
                      isCreatingLink
                        ? "Creating Snapshot..."
                        : "Create Shareable Link"
                    }
                    onPress={handleCreateLink}
                    disabled={isCreatingLink || !isOnline}
                    iconLeft={
                      isCreatingLink ? (
                        <ActivityIndicator
                          size="small"
                          color={colors.onPrimary}
                        />
                      ) : (
                        <Link2 size={16} color={colors.onPrimary} />
                      )
                    }
                  />

                  {latestCreated && latestShareUrl && (
                    <View
                      style={[
                        styles.createdBox,
                        {
                          backgroundColor: colors.secondarySoft,
                          borderColor: colors.secondary,
                          borderRadius: radius.md,
                          padding: spacing.sm,
                          gap: spacing.xs,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          {
                            color: colors.secondaryAccessibleText,
                            fontWeight: "700",
                          },
                        ]}
                      >
                        Read-Only Link Ready (v
                        {latestCreated.share.itineraryVersion})
                      </Text>
                      <Text
                        style={[
                          typography.caption,
                          { color: colors.textPrimary },
                        ]}
                        selectable
                        numberOfLines={2}
                      >
                        {latestShareUrl}
                      </Text>
                      <View style={styles.btnRow}>
                        <AppButton
                          title="Copy Link"
                          variant="secondary"
                          onPress={() => handleCopyUrl(latestShareUrl)}
                          iconLeft={<Copy size={14} color={colors.primary} />}
                          style={{ flex: 1 }}
                        />
                        <AppButton
                          title="Share"
                          onPress={() =>
                            ShareService.shareTextNatively({
                              title: `${title} — Shared Itinerary`,
                              message: `${title}\nView read-only itinerary: ${latestShareUrl}`,
                              url: latestShareUrl,
                            })
                          }
                          iconLeft={
                            <Share2 size={14} color={colors.onPrimary} />
                          }
                          style={{ flex: 1 }}
                        />
                      </View>
                    </View>
                  )}
                </SurfaceCard>

                {/* Active & Revoked Sharing Management */}
                <SurfaceCard style={{ gap: spacing.xs }}>
                  <View style={styles.sectionTitleRow}>
                    <Text
                      style={[typography.label, { color: colors.textPrimary }]}
                    >
                      Manage Shared Links
                    </Text>
                    <TouchableOpacity
                      onPress={loadExistingShares}
                      disabled={isLoadingShares || !isOnline}
                      accessibilityRole="button"
                      accessibilityLabel="Refresh sharing links"
                      style={{ padding: 6 }}
                    >
                      <RefreshCw size={15} color={colors.primary} />
                    </TouchableOpacity>
                  </View>

                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Revoking a link disables future web access immediately,
                    though it cannot revoke PDFs, screenshots, or text copies
                    already received by other people.
                  </Text>

                  {isLoadingShares ? (
                    <ActivityIndicator
                      size="small"
                      color={colors.primary}
                      style={{ marginVertical: 10 }}
                    />
                  ) : shares.length === 0 ? (
                    <Text
                      style={[
                        typography.caption,
                        { color: colors.textMuted, paddingVertical: 6 },
                      ]}
                    >
                      No sharing links created for this trip yet.
                    </Text>
                  ) : (
                    shares.map((s) => {
                      const isActive = s.status === "active";
                      return (
                        <View
                          key={s.shareId}
                          style={[
                            styles.shareItem,
                            {
                              borderColor: colors.border,
                              borderRadius: radius.md,
                              padding: spacing.sm,
                              gap: 4,
                            },
                          ]}
                        >
                          <View style={styles.sectionTitleRow}>
                            <Text
                              style={[
                                typography.label,
                                { color: colors.textPrimary },
                              ]}
                            >
                              Snapshot v{s.itineraryVersion} (···{s.tokenHint})
                            </Text>
                            <Text
                              style={[
                                typography.caption,
                                {
                                  color: isActive
                                    ? colors.success
                                    : colors.error,
                                  fontWeight: "700",
                                },
                              ]}
                            >
                              {s.status.toUpperCase()}
                            </Text>
                          </View>
                          <Text
                            style={[
                              typography.caption,
                              { color: colors.textSecondary },
                            ]}
                          >
                            Sections: {s.selectedSections.length} · Created{" "}
                            {s.createdAt.slice(0, 10)} · Expires{" "}
                            {s.expiresAt ? s.expiresAt.slice(0, 10) : "Never"}
                          </Text>
                          {s.needsRefresh && (
                            <Text
                              style={[
                                typography.caption,
                                { color: colors.warning },
                              ]}
                            >
                              Itinerary updated since this snapshot was created —
                              create a new link to share newer changes.
                            </Text>
                          )}
                          {isActive && (
                            <TouchableOpacity
                              onPress={() => handleRevoke(s.shareId)}
                              disabled={revokingId === s.shareId}
                              style={[styles.revokeBtn, { marginTop: 4 }]}
                            >
                              <Trash2 size={14} color={colors.error} />
                              <Text
                                style={[
                                  typography.caption,
                                  { color: colors.error, fontWeight: "700" },
                                ]}
                              >
                                {revokingId === s.shareId
                                  ? "Revoking..."
                                  : "Revoke Link"}
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })
                  )}
                </SurfaceCard>
              </View>
            )}

            {/* FORMAT 2: OFFLINE-CAPABLE A4 PDF EXPORT */}
            {format === "pdf" && (
              <SurfaceCard style={{ gap: spacing.sm }}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  A4 PDF Export Format
                </Text>
                <Text
                  style={[typography.caption, { color: colors.textSecondary }]}
                >
                  Generated locally on your device using Ocean &amp; Adventure
                  A4 templates. Works completely offline without remote images
                  or stylesheets.
                </Text>

                {(isOfflineSnapshot || isOutdated) && (
                  <View
                    style={[
                      styles.banner,
                      {
                        backgroundColor: isOutdated
                          ? colors.warningSoft
                          : colors.primarySoft,
                        borderRadius: radius.sm,
                        padding: spacing.xs,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: isOutdated ? colors.warning : colors.primary,
                          flex: 1,
                        },
                      ]}
                    >
                      {isOutdated
                        ? `Notice: Downloaded offline snapshot (v${record.itineraryVersion ?? 1}) may be outdated.`
                        : `Exporting from offline snapshot v${record.itineraryVersion ?? 1} (updated ${record.updatedAt.slice(0, 10)}).`}
                    </Text>
                  </View>
                )}

                <View style={styles.btnRow}>
                  {(
                    [
                      {
                        key: "quick",
                        title: "Quick Itinerary",
                        desc: "Compact schedule & key details",
                      },
                      {
                        key: "detailed",
                        title: "Detailed Guide",
                        desc: "Cover page, stays & full notes",
                      },
                    ] as const
                  ).map((opt) => {
                    const active = pdfFormat === opt.key;
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        onPress={() => {
                          setPdfFormat(opt.key);
                          setPdfArtifact(null);
                        }}
                        style={[
                          styles.pdfFmtCard,
                          {
                            flex: 1,
                            borderRadius: radius.md,
                            borderColor: active
                              ? colors.primary
                              : colors.border,
                            backgroundColor: active
                              ? colors.primarySoft
                              : colors.surfaceMuted,
                            padding: spacing.sm,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.label,
                            {
                              color: active
                                ? colors.primary
                                : colors.textPrimary,
                            },
                          ]}
                        >
                          {opt.title}
                        </Text>
                        <Text
                          style={[
                            typography.caption,
                            { color: colors.textSecondary, marginTop: 2 },
                          ]}
                        >
                          {opt.desc}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <AppButton
                  title={
                    isGeneratingPdf
                      ? "Generating PDF..."
                      : pdfArtifact
                        ? "Regenerate PDF"
                        : "Generate A4 PDF"
                  }
                  onPress={handleGeneratePdf}
                  disabled={isGeneratingPdf}
                  iconLeft={
                    isGeneratingPdf ? (
                      <ActivityIndicator
                        size="small"
                        color={colors.onPrimary}
                      />
                    ) : (
                      <FileDown size={16} color={colors.onPrimary} />
                    )
                  }
                />

                {pdfArtifact && pdfArtifact.uri !== "web-print-dialog" && (
                  <View style={[styles.btnRow, { marginTop: 4 }]}>
                    <AppButton
                      title="Preview"
                      variant="secondary"
                      onPress={handlePreviewPdf}
                      iconLeft={<Eye size={15} color={colors.primary} />}
                      style={{ flex: 1 }}
                    />
                    <AppButton
                      title="Share / Save PDF"
                      onPress={handleSharePdf}
                      iconLeft={<Share2 size={15} color={colors.onPrimary} />}
                      style={{ flex: 1 }}
                    />
                  </View>
                )}
              </SurfaceCard>
            )}

            {/* FORMAT 3: NATIVE TEXT SUMMARY */}
            {format === "text" && (
              <SurfaceCard style={{ gap: spacing.sm }}>
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  Plain-Text Summary (WhatsApp, Email &amp; Messages)
                </Text>
                <Text
                  style={[typography.caption, { color: colors.textSecondary }]}
                >
                  Opens your device&apos;s native share sheet so you control
                  who receives your trip summary.
                </Text>

                <View
                  style={[
                    styles.textPreviewBox,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      padding: spacing.sm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: colors.textPrimary, fontFamily: "monospace" },
                    ]}
                    numberOfLines={14}
                  >
                    {plainTextPreview}
                  </Text>
                </View>

                <View style={styles.btnRow}>
                  <AppButton
                    title="Copy Text"
                    variant="secondary"
                    onPress={handleCopyText}
                    iconLeft={<Copy size={15} color={colors.primary} />}
                    style={{ flex: 1 }}
                  />
                  <AppButton
                    title="Share via App"
                    onPress={handleShareTextNative}
                    iconLeft={<Share2 size={15} color={colors.onPrimary} />}
                    style={{ flex: 1 }}
                  />
                </View>
              </SurfaceCard>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "90%",
    flexShrink: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  formatBar: {
    flexDirection: "row",
    borderWidth: 1,
  },
  formatTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderTopWidth: 1,
    paddingVertical: 8,
  },
  secLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  privTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  optChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  createdBox: {
    borderWidth: 1,
  },
  btnRow: {
    flexDirection: "row",
    gap: 8,
  },
  shareItem: {
    borderWidth: 1,
  },
  revokeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  pdfFmtCard: {
    borderWidth: 1,
  },
  textPreviewBox: {
    borderWidth: 1,
  },
});
