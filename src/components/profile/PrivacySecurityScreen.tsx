import React, { useCallback, useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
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
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  KeyRound,
  Link2Off,
  LogOut,
  MonitorSmartphone,
  Shield,
  Sparkles,
  Trash2,
  X,
} from "lucide-react-native";
import AppButton from "../AppButton";
import ConfirmDialog from "../plan/ConfirmDialog";
import SurfaceCard from "../SurfaceCard";
import { useI18n } from "../../i18n";
import { AccountService } from "../../services/accountService";
import { AuthService } from "../../services/authService";
import { ShareService } from "../../services/shareService";
import { useTheme } from "../../theme";
import type {
  AccountDeletionResultDTO,
  DataExportRequestDTO,
  PrivacyPreferencesDTO,
  PublicLinkOverviewItemDTO,
  UserProfileDTO,
  UserSessionDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";

interface PrivacySecurityScreenProps {
  user: AuthUser;
  profile: UserProfileDTO;
  initialPrivacy: PrivacyPreferencesDTO;
  onBack: () => void;
  onPrivacyUpdated: (next: PrivacyPreferencesDTO) => void;
  onForceSignOutAll: () => Promise<void>;
  onAccountDeleted: (result: AccountDeletionResultDTO) => Promise<void>;
}

export default function PrivacySecurityScreen({
  user,
  profile,
  initialPrivacy,
  onBack,
  onPrivacyUpdated,
  onForceSignOutAll,
  onAccountDeleted,
}: PrivacySecurityScreenProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { t } = useI18n();

  const [privacy, setPrivacy] = useState<PrivacyPreferencesDTO>(initialPrivacy);
  const [sessions, setSessions] = useState<UserSessionDTO[]>([]);
  const [shares, setShares] = useState<PublicLinkOverviewItemDTO[]>([]);
  const [exportInfo, setExportInfo] = useState<{
    req: DataExportRequestDTO;
    summary: { tripsCount: number; draftsCount: number };
  } | null>(null);

  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [currentPwdInput, setCurrentPwdInput] = useState("");
  const [newPwdInput, setNewPwdInput] = useState("");
  const [confirmNewPwdInput, setConfirmNewPwdInput] = useState("");
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteEmailInput, setDeleteEmailInput] = useState("");
  const [deletePhraseInput, setDeletePhraseInput] = useState("");
  const [deleteReasonInput, setDeleteReasonInput] = useState("");

  const loadSecurityData = useCallback(() => {
    Promise.all([
      AccountService.listSessions(user),
      AccountService.listAllSharedLinks(user),
    ])
      .then(([sessRows, shareRows]) => {
        setSessions(sessRows);
        setShares(shareRows);
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    loadSecurityData();
  }, [loadSecurityData]);

  const handleTogglePrivacy = async (
    key: "aiPersonalizationEnabled" | "analyticsOptIn",
    value: boolean
  ) => {
    const prev = privacy;
    setPrivacy({ ...privacy, [key]: value });
    setErrorMsg(null);
    try {
      const saved = await AccountService.updatePrivacyPreferences(
        { [key]: value },
        user
      );
      setPrivacy(saved);
      onPrivacyUpdated(saved);
    } catch (err) {
      setPrivacy(prev);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to update privacy setting."
      );
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setErrorMsg(null);
    try {
      await AccountService.revokeSession(sessionId, user);
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
      setStatusMsg("Session revoked.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to revoke session."
      );
    }
  };

  const handleRevokeShare = async (tripId: string, shareId: string) => {
    setErrorMsg(null);
    try {
      await ShareService.revokeShare(tripId, shareId, user);
      setShares((prev) =>
        prev.map((s) => (s.shareId === shareId ? { ...s, status: "revoked" } : s))
      );
      setStatusMsg("Public share link revoked.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to revoke share link."
      );
    }
  };

  const handleRequestExport = async () => {
    setIsBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await AccountService.requestDataExport(user);
      setExportInfo({ req: res.exportRequest, summary: res.previewSummary });
      setStatusMsg(
        `JSON archive prepared (${Math.max(
          1,
          Math.round(res.exportRequest.payloadSizeBytes / 1024)
        )} KB). Tap Save / Share below before link expiry.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to generate data export."
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownloadExport = async () => {
    if (!exportInfo?.req.downloadToken) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const jsonText = await AccountService.fetchExportJsonText(
        exportInfo.req.exportId,
        exportInfo.req.downloadToken,
        user
      );
      if (Platform.OS === "web") {
        await Clipboard.setStringAsync(jsonText);
        setStatusMsg("Personal data JSON copied to clipboard.");
        return;
      }
      const filename = `roamai-export-${exportInfo.req.exportId}.json`;
      const outFile = new File(Paths.cache, filename);
      outFile.write(jsonText);
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(outFile.uri, {
          mimeType: "application/json",
          dialogTitle: "Export Personal RoamAI Data",
        });
      }
      setStatusMsg("Personal data JSON archive exported.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to download export file."
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteAccountConfirm = async () => {
    setErrorMsg(null);
    if (
      deleteEmailInput.trim().toLowerCase() !==
      profile.email.trim().toLowerCase()
    ) {
      setErrorMsg("Email entered does not match your signed-in account.");
      return;
    }
    if (deletePhraseInput.trim() !== "DELETE") {
      setErrorMsg('Please type "DELETE" in uppercase to confirm deletion.');
      return;
    }

    setIsBusy(true);
    try {
      const res = await AccountService.deleteAccount(
        {
          confirmEmail: deleteEmailInput.trim(),
          reason: deleteReasonInput.trim() || undefined,
        },
        user
      );
      if (res.status !== "completed") {
        setErrorMsg("Account deletion did not complete on server. Please retry.");
        return;
      }
      setShowDeleteModal(false);
      await onAccountDeleted(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Account deletion failed. Nothing was confirmed removed."
      );
    } finally {
      setIsBusy(false);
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
          {t("privacySecurity.title")}
        </Text>
      </View>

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

        {/* Auth Method & Credential Honesty */}
        <SurfaceCard style={{ gap: spacing.xs }}>
          <View style={styles.titleRow}>
            <KeyRound size={17} color={colors.primary} />
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("privacySecurity.authMethodNoteTitle")}
            </Text>
          </View>
          <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
            {profile.email} ·{" "}
            {profile.authMethod === "guest"
              ? "Guest Mode"
              : profile.authMethod === "password"
                ? "Email & Password"
                : "Email Session Token"}
          </Text>
          {profile.hasPassword ? (
            <TouchableOpacity
              onPress={() => {
                setCurrentPwdInput("");
                setNewPwdInput("");
                setConfirmNewPwdInput("");
                setErrorMsg(null);
                setShowChangePasswordModal(true);
              }}
              style={[
                styles.outlineAction,
                { borderColor: colors.primary, borderRadius: radius.md },
              ]}
              accessibilityRole="button"
            >
              <Text style={[typography.label, { color: colors.primary }]}>
                {t("privacySecurity.changePasswordBtn")}
              </Text>
            </TouchableOpacity>
          ) : (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {t("privacySecurity.passwordNotApplicableNote")}
            </Text>
          )}
        </SurfaceCard>

        {/* Active Sessions & Revocation */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <View style={styles.titleRow}>
            <MonitorSmartphone size={17} color={colors.primary} />
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("privacySecurity.sessionsTitle")} ({sessions.length})
            </Text>
          </View>
          {sessions.length === 0 ? (
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Current device session active.
            </Text>
          ) : (
            sessions.map((sess) => (
              <View
                key={sess.sessionId}
                style={[styles.rowBetween, { paddingVertical: 6 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {sess.deviceLabel}
                    {sess.isCurrent ? " (This Device)" : ""}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {sess.platform} · Active {sess.lastActiveAt.slice(0, 10)}
                  </Text>
                </View>
                {!sess.isCurrent && (
                  <TouchableOpacity
                    onPress={() => handleRevokeSession(sess.sessionId)}
                    style={[
                      styles.pillBtn,
                      {
                        backgroundColor: colors.errorSoft,
                        borderRadius: radius.pill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        { color: colors.error, fontWeight: "700" },
                      ]}
                    >
                      {t("privacySecurity.revokeSession")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}

          <TouchableOpacity
            onPress={() => setConfirmSignOutAll(true)}
            style={[
              styles.outlineAction,
              { borderColor: colors.border, borderRadius: radius.md },
            ]}
          >
            <LogOut size={15} color={colors.error} />
            <Text
              style={[typography.caption, { color: colors.error, fontWeight: "700" }]}
            >
              {t("privacySecurity.signOutAllDevices")}
            </Text>
          </TouchableOpacity>
        </SurfaceCard>

        {/* AI Personalization & Analytics Privacy Controls */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <View style={styles.titleRow}>
            <Shield size={17} color={colors.primary} />
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              Privacy Controls
            </Text>
          </View>

          <View style={styles.rowBetween}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <View style={styles.titleRow}>
                <Sparkles size={14} color={colors.ai} />
                <Text style={[typography.label, { color: colors.ai }]}>
                  {t("privacySecurity.aiPersonalizationToggle")}
                </Text>
              </View>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {t("privacySecurity.aiPersonalizationExplain")}
              </Text>
            </View>
            <Switch
              value={privacy.aiPersonalizationEnabled}
              onValueChange={(v) =>
                handleTogglePrivacy("aiPersonalizationEnabled", v)
              }
            />
          </View>

          <View
            style={[
              styles.rowBetween,
              {
                borderTopWidth: 1,
                borderTopColor: colors.divider,
                paddingTop: spacing.sm,
              },
            ]}
          >
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {t("privacySecurity.analyticsOptInToggle")}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {t("privacySecurity.analyticsOptInExplain")}
              </Text>
            </View>
            <Switch
              value={privacy.analyticsOptIn}
              onValueChange={(v) => handleTogglePrivacy("analyticsOptIn", v)}
            />
          </View>
        </SurfaceCard>

        {/* Public Itinerary Share Links Management */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {t("privacySecurity.publicLinksTitle")} ({shares.length})
          </Text>
          {shares.length === 0 ? (
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              {t("privacySecurity.noPublicLinks")}
            </Text>
          ) : (
            shares.map((sh) => (
              <View
                key={sh.shareId}
                style={[
                  styles.rowBetween,
                  {
                    borderTopWidth: 1,
                    borderTopColor: colors.divider,
                    paddingTop: 8,
                  },
                ]}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text
                    numberOfLines={1}
                    style={[typography.label, { color: colors.textPrimary }]}
                  >
                    {sh.tripTitle}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {sh.status.toUpperCase()} · {sh.selectedSections.length} sections
                    {sh.expiresAt ? ` · Exp ${sh.expiresAt.slice(0, 10)}` : ""}
                  </Text>
                </View>
                {sh.status === "active" && (
                  <TouchableOpacity
                    onPress={() => handleRevokeShare(sh.tripId, sh.shareId)}
                    style={[
                      styles.pillBtn,
                      {
                        backgroundColor: colors.errorSoft,
                        borderRadius: radius.pill,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                      },
                    ]}
                  >
                    <Link2Off size={12} color={colors.error} />
                    <Text
                      style={[
                        typography.caption,
                        { color: colors.error, fontWeight: "700" },
                      ]}
                    >
                      {t("privacySecurity.revokeLink")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}
        </SurfaceCard>

        {/* Personal Data Export */}
        <SurfaceCard style={{ gap: spacing.sm }}>
          <View style={styles.titleRow}>
            <Download size={17} color={colors.primary} />
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {t("privacySecurity.dataExportTitle")}
            </Text>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            Exports profile details, saved preferences, trips, expenses, notes,
            and assistant history in structured JSON. Passwords and auth secrets
            are strictly excluded.
          </Text>
          <AppButton
            title={
              isBusy ? t("common.loading") : t("privacySecurity.requestExportBtn")
            }
            variant="secondary"
            onPress={handleRequestExport}
            disabled={isBusy}
          />
          {exportInfo && (
            <AppButton
              title={t("privacySecurity.downloadExportBtn")}
              onPress={handleDownloadExport}
              disabled={isBusy}
            />
          )}
        </SurfaceCard>

        {/* Account Deletion */}
        <SurfaceCard
          style={{
            gap: spacing.sm,
            borderColor: colors.error,
          }}
        >
          <View style={styles.titleRow}>
            <AlertTriangle size={17} color={colors.error} />
            <Text style={[typography.label, { color: colors.error }]}>
              {t("privacySecurity.deleteAccountTitle")}
            </Text>
          </View>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {t("privacySecurity.deleteAccountWarning")}
          </Text>
          <AppButton
            title={t("privacySecurity.deleteAccountBtn")}
            variant="danger"
            onPress={() => {
              setDeleteEmailInput("");
              setDeletePhraseInput("");
              setDeleteReasonInput("");
              setErrorMsg(null);
              setShowDeleteModal(true);
            }}
            iconLeft={<Trash2 size={15} color={colors.error} />}
          />
        </SurfaceCard>
      </ScrollView>

      <ConfirmDialog
        visible={confirmSignOutAll}
        title="Sign Out From All Devices?"
        message="This immediately revokes all active mobile and web sessions for your account, including this device."
        confirmLabel="Sign Out All"
        confirmVariant="danger"
        onCancel={() => setConfirmSignOutAll(false)}
        onConfirm={async () => {
          setConfirmSignOutAll(false);
          await onForceSignOutAll();
        }}
      />

      {/* Explicit Multi-Step Account Deletion Verification Modal */}
      <Modal
        visible={showDeleteModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowDeleteModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: colors.surface,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
                padding: spacing.md,
                gap: spacing.sm,
              },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[typography.h3, { color: colors.error }]}>
                Confirm Permanent Deletion
              </Text>
              <TouchableOpacity
                onPress={() => setShowDeleteModal(false)}
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
              >
                <X size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              This cannot be undone. Enter your account email ({profile.email})
              and type DELETE to confirm permanent removal. An anonymized hashed
              audit record is kept solely to prevent cancelled background jobs
              from recreating deleted data.
            </Text>

            <TextInput
              value={deleteEmailInput}
              onChangeText={setDeleteEmailInput}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Confirm account email"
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
              value={deletePhraseInput}
              onChangeText={setDeletePhraseInput}
              autoCapitalize="characters"
              placeholder='Type "DELETE" to confirm'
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
              value={deleteReasonInput}
              onChangeText={setDeleteReasonInput}
              placeholder="Reason (optional)"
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

            <AppButton
              title={
                isBusy ? "Deleting Account..." : "Permanently Delete Account"
              }
              variant="danger"
              onPress={handleDeleteAccountConfirm}
              disabled={isBusy}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={showChangePasswordModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowChangePasswordModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: colors.surface,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
                padding: spacing.md,
                gap: spacing.sm,
              },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                {t("privacySecurity.changePasswordBtn")}
              </Text>
              <TouchableOpacity
                onPress={() => setShowChangePasswordModal(false)}
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
              >
                <X size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <TextInput
              value={currentPwdInput}
              onChangeText={setCurrentPwdInput}
              placeholder="Current password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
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
              value={newPwdInput}
              onChangeText={setNewPwdInput}
              placeholder="New password (at least 8 characters)"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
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
              value={confirmNewPwdInput}
              onChangeText={setConfirmNewPwdInput}
              placeholder="Confirm new password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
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

            <AppButton
              title={isBusy ? "Updating..." : t("privacySecurity.changePasswordBtn")}
              onPress={async () => {
                if (newPwdInput.length < 8) {
                  setErrorMsg("New password must be at least 8 characters.");
                  return;
                }
                if (newPwdInput !== confirmNewPwdInput) {
                  setErrorMsg("New passwords do not match.");
                  return;
                }
                setIsBusy(true);
                setErrorMsg(null);
                setStatusMsg(null);
                try {
                  await AuthService.changePassword(
                    {
                      currentPassword: currentPwdInput,
                      newPassword: newPwdInput,
                    },
                    user
                  );
                  setShowChangePasswordModal(false);
                  setStatusMsg("Password updated successfully.");
                } catch (err) {
                  setErrorMsg(
                    err instanceof Error ? err.message : "Could not update password."
                  );
                } finally {
                  setIsBusy(false);
                }
              }}
              disabled={isBusy}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  outlineAction: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    paddingVertical: 9,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "88%",
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});

