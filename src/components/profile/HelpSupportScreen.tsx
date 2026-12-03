import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Constants from "expo-constants";
import * as ImagePicker from "expo-image-picker";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Image as ImageIcon,
  Info,
  ShieldCheck,
} from "lucide-react-native";
import AppButton from "../AppButton";
import SurfaceCard from "../SurfaceCard";
import { useI18n } from "../../i18n";
import { AccountService } from "../../services/accountService";
import { useTheme } from "../../theme";
import type {
  SupportTicketCategory,
  SupportTicketDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";

const FAQ_ITEMS = [
  {
    q: "How are my saved Travel Preferences used in Plan AI?",
    a: "When AI Personalization is enabled in Privacy & Security, saved preferences prefill new trips. You can override any field per trip, and existing drafts or past itineraries are never altered.",
  },
  {
    q: "Why does Actual Distance say 'Unavailable'?",
    a: "RoamAI only reports actual travelled distance when recorded directly. Pre-trip road and route distances are estimates shown inside each trip's Route tab.",
  },
  {
    q: "Why do far-future trips show Historical Climate instead of daily forecasts?",
    a: "Live meteorological forecasts extend up to 16 days ahead (Open-Meteo). Trips beyond that window display multi-year historical seasonal climate averages for planning guidance.",
  },
  {
    q: "Does changing my preferred currency convert old trips?",
    a: "No. Changing display currency applies to future trips only so historical accounting budgets and expenses remain accurate without fabricated FX conversion.",
  },
];

const CATEGORIES: { id: SupportTicketCategory; label: string }[] = [
  { id: "bug_report", label: "Report Problem" },
  { id: "feature_request", label: "Suggest Feature" },
  { id: "account_help", label: "Account Help" },
  { id: "trip_issue", label: "Trip / Route Issue" },
  { id: "feedback", label: "Feedback" },
];

interface HelpSupportScreenProps {
  user: AuthUser;
  onBack: () => void;
}

export default function HelpSupportScreen({
  user,
  onBack,
}: HelpSupportScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { t } = useI18n();

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [category, setCategory] = useState<SupportTicketCategory>("bug_report");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [includeDiagnostics, setIncludeDiagnostics] = useState(false);
  const [attachment, setAttachment] = useState<{
    name: string;
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    base64: string;
  } | null>(null);

  const [tickets, setTickets] = useState<SupportTicketDTO[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showLegalDoc, setShowLegalDoc] = useState<"privacy" | "terms" | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const appVersion = Constants.expoConfig?.version || "1.0.0";

  useEffect(() => {
    let active = true;
    AccountService.listSupportTickets(user)
      .then((rows) => {
        if (active) setTickets(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const handleAttachScreenshot = async () => {
    setErrorMsg(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg("Photo access permission is required to attach a screenshot.");
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.7,
        base64: true,
      });
      if (res.canceled || !res.assets?.[0]?.base64) return;
      const asset = res.assets[0];
      const base64Data = asset.base64;
      if (!base64Data) return;
      const rawMime = (asset.mimeType || "image/jpeg").toLowerCase();
      const mimeType: "image/jpeg" | "image/png" | "image/webp" =
        rawMime.includes("png")
          ? "image/png"
          : rawMime.includes("webp")
            ? "image/webp"
            : "image/jpeg";
      setAttachment({
        name: asset.fileName || "screenshot.jpg",
        mimeType,
        base64: base64Data,
      });
    } catch {
      setErrorMsg("Unable to attach image.");
    }
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (subject.trim().length < 3 || description.trim().length < 10) {
      setErrorMsg(
        "Please enter a subject (min 3 chars) and description (min 10 chars)."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await AccountService.submitSupportTicket(
        {
          category,
          subject: subject.trim(),
          description: description.trim(),
          ...(attachment
            ? {
                attachmentMimeType: attachment.mimeType,
                attachmentBase64: attachment.base64,
                attachmentName: attachment.name,
              }
            : {}),
          diagnosticsIncluded: includeDiagnostics,
          ...(includeDiagnostics
            ? {
                diagnosticsSummary: {
                  appVersion,
                  platform: Platform.OS,
                  osVersion: String(Platform.Version),
                },
              }
            : {}),
        },
        user
      );
      setTickets((prev) => [created, ...prev]);
      setSubject("");
      setDescription("");
      setAttachment(null);
      setStatusMsg(
        `Support request ${created.ticketId} submitted. Track status below.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to submit support request."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={["top", "bottom"]}
    >
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
            minHeight: sizes.headerMinHeight,
            paddingHorizontal: spacing.sm,
          },
        ]}
      >
        <TouchableOpacity
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          style={[
            styles.iconBtn,
            { minWidth: sizes.touchTargetMin, minHeight: sizes.touchTargetMin },
          ]}
        >
          <ArrowLeft size={sizes.icon.md} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text
          numberOfLines={1}
          style={[typography.h3, { color: colors.textPrimary, flex: 1 }]}
        >
          {t("support.title")}
        </Text>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{
            padding: spacing.screenPadding,
            gap: spacing.md,
            maxWidth: sizes.contentMaxWidth,
            width: "100%",
            alignSelf: "center",
          }}
        >
          {errorMsg && (
            <View
              style={[
                styles.banner,
                { backgroundColor: colors.errorSoft, borderRadius: radius.md },
              ]}
            >
              <Text style={[typography.bodySm, { color: colors.error }]}>
                {errorMsg}
              </Text>
            </View>
          )}
          {statusMsg && (
            <View
              style={[
                styles.banner,
                { backgroundColor: colors.successSoft, borderRadius: radius.md },
              ]}
            >
              <Text style={[typography.bodySm, { color: colors.success }]}>
                {statusMsg}
              </Text>
            </View>
          )}

          {/* FAQs */}
          <SurfaceCard style={{ gap: spacing.xs }}>
            <View style={styles.titleRow}>
              <HelpCircle size={17} color={colors.primary} />
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {t("support.faqTitle")}
              </Text>
            </View>
            {FAQ_ITEMS.map((item, idx) => {
              const open = openFaqIdx === idx;
              return (
                <TouchableOpacity
                  key={item.q}
                  onPress={() => setOpenFaqIdx(open ? null : idx)}
                  style={[
                    styles.faqItem,
                    idx < FAQ_ITEMS.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: colors.divider,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text
                      style={[
                        typography.label,
                        { color: colors.textPrimary, flex: 1, paddingRight: 8 },
                      ]}
                    >
                      {item.q}
                    </Text>
                    {open ? (
                      <ChevronUp size={16} color={colors.textMuted} />
                    ) : (
                      <ChevronDown size={16} color={colors.textMuted} />
                    )}
                  </View>
                  {open && (
                    <Text
                      style={[
                        typography.bodySm,
                        { color: colors.textSecondary, marginTop: 6 },
                      ]}
                    >
                      {item.a}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </SurfaceCard>

          {/* Support Ticket Form */}
          <SurfaceCard style={{ gap: spacing.sm }}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("support.submitRequestTitle")}
            </Text>
            <View style={styles.chipWrap}>
              {CATEGORIES.map((cat) => {
                const selected = category === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    onPress={() => setCategory(cat.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected
                          ? colors.secondarySoft
                          : colors.surfaceMuted,
                        borderColor: selected ? colors.secondary : colors.border,
                        borderRadius: radius.pill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: selected
                            ? colors.secondaryAccessibleText
                            : colors.textSecondary,
                          fontWeight: selected ? "700" : "500",
                        },
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              value={subject}
              onChangeText={setSubject}
              placeholder={t("support.subjectPlaceholder")}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              multiline
              placeholder={t("support.descriptionPlaceholder")}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  minHeight: 88,
                  textAlignVertical: "top",
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            />

            <View style={styles.rowBetween}>
              <TouchableOpacity
                onPress={handleAttachScreenshot}
                style={[
                  styles.attachBtn,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <ImageIcon size={14} color={colors.primary} />
                <Text style={[typography.caption, { color: colors.primary }]}>
                  {attachment ? attachment.name : "Attach Screenshot (Optional)"}
                </Text>
              </TouchableOpacity>
              {attachment && (
                <TouchableOpacity onPress={() => setAttachment(null)}>
                  <Text style={[typography.caption, { color: colors.error }]}>
                    Remove
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.rowBetween}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[typography.caption, { color: colors.textPrimary }]}>
                  {t("support.includeDiagnostics")}
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  Sends only v{appVersion} &amp; {Platform.OS} platform label
                </Text>
              </View>
              <Switch
                value={includeDiagnostics}
                onValueChange={setIncludeDiagnostics}
              />
            </View>

            <AppButton
              title={isSubmitting ? t("common.saving") : t("support.submitBtn")}
              onPress={handleSubmit}
              disabled={isSubmitting}
            />
          </SurfaceCard>

          {/* Submitted Tickets History */}
          <SurfaceCard style={{ gap: spacing.xs }}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("support.myTicketsTitle")} ({tickets.length})
            </Text>
            {tickets.length === 0 ? (
              <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                {t("support.noTickets")}
              </Text>
            ) : (
              tickets.map((tk) => (
                <View
                  key={tk.ticketId}
                  style={[
                    styles.ticketRow,
                    { borderTopColor: colors.divider },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.label,
                        { color: colors.textPrimary, flex: 1 },
                      ]}
                    >
                      {tk.subject}
                    </Text>
                    <Text
                      style={[
                        typography.caption,
                        {
                          color: colors.secondaryAccessibleText,
                          fontWeight: "700",
                        },
                      ]}
                    >
                      {tk.status.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {tk.ticketId} · {tk.category.replace("_", " ")} ·{" "}
                    {tk.createdAt.slice(0, 10)}
                  </Text>
                  {Array.isArray(tk.replies) && tk.replies.length > 0 && (
                    <View
                      style={{
                        marginTop: 6,
                        paddingTop: 6,
                        borderTopWidth: 1,
                        borderTopColor: colors.divider,
                        gap: 4,
                      }}
                    >
                      {tk.replies.map((rep) => (
                        <View key={rep.replyId} style={{ gap: 2 }}>
                          <Text
                            style={[
                              typography.caption,
                              { color: colors.primary, fontWeight: "700" },
                            ]}
                          >
                            {rep.authorLabel} · {rep.createdAt.slice(0, 10)}
                          </Text>
                          <Text
                            style={[
                              typography.bodySm,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {rep.body}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ))
            )}
          </SurfaceCard>

          {/* Legal Disclosures & About Application */}
          <SurfaceCard style={{ gap: spacing.sm }}>
            <View style={styles.titleRow}>
              <ShieldCheck size={17} color={colors.primary} />
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {t("support.legalTitle")} &amp; {t("support.aboutAppTitle")}
              </Text>
            </View>
            <View style={styles.chipWrap}>
              <TouchableOpacity
                onPress={() =>
                  setShowLegalDoc((cur) => (cur === "privacy" ? null : "privacy"))
                }
                style={[
                  styles.chip,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: colors.primary }]}>
                  Privacy Summary
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  setShowLegalDoc((cur) => (cur === "terms" ? null : "terms"))
                }
                style={[
                  styles.chip,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: colors.primary }]}>
                  Terms &amp; Attribution
                </Text>
              </TouchableOpacity>
            </View>

            {showLegalDoc === "privacy" && (
              <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                RoamAI isolates trip itineraries, budgets, offline caches, and
                preferences by authenticated account. Travel preferences are used
                only to prefill your planning flows unless AI personalization is
                turned off. Analytics remain opt-in only.
              </Text>
            )}
            {showLegalDoc === "terms" && (
              <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                RoamAI itineraries, route durations, budgets, and weather impacts
                are planning aids only and do not guarantee road accessibility,
                venue availability, or safety. Weather forecast and historical
                climate data provided via Open-Meteo.com (CC BY 4.0).
              </Text>
            )}

            <View style={[styles.titleRow, { marginTop: 4 }]}>
              <Info size={14} color={colors.textMuted} />
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                RoamAI Mobile v{appVersion} · Ocean &amp; Adventure Design System
              </Text>
            </View>
          </SurfaceCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    gap: 8,
  },
  iconBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  banner: { padding: 12 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  faqItem: {
    paddingVertical: 10,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  attachBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  ticketRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    marginTop: 4,
    gap: 2,
  },
});
