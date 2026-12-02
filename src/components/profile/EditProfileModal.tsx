import React, { useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Camera, CheckCircle2, Mail, Trash2, X } from "lucide-react-native";
import AppButton from "../AppButton";
import SurfaceCard from "../SurfaceCard";
import { useI18n } from "../../i18n";
import { AccountService } from "../../services/accountService";
import { useTheme } from "../../theme";
import type { UserProfileDTO } from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";

interface EditProfileModalProps {
  visible: boolean;
  profile: UserProfileDTO;
  user: AuthUser;
  onClose: () => void;
  onProfileUpdated: (nextProfile: UserProfileDTO) => void;
}

export default function EditProfileModal({
  visible,
  profile,
  user,
  onClose,
  onProfileUpdated,
}: EditProfileModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const { t } = useI18n();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [phoneNumber, setPhoneNumber] = useState(profile.phoneNumber ?? "");
  const [defaultCity, setDefaultCity] = useState(
    profile.defaultDepartureCity ?? ""
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isPhotoBusy, setIsPhotoBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Verified email change sub-flow
  const [showEmailChange, setShowEmailChange] = useState(false);
  const [confirmCurrentEmail, setConfirmCurrentEmail] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [awaitingCode, setAwaitingCode] = useState(false);
  const [previewChallengeCode, setPreviewChallengeCode] = useState<string | null>(
    null
  );

  const initials = (displayName || profile.displayName || "R")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  const handlePickPhoto = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg(
          "Photo library permission was denied. Enable photo access in device settings."
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (!asset.base64) {
        setErrorMsg("Unable to read image data from selected photo.");
        return;
      }

      const rawMime = (asset.mimeType || "image/jpeg").toLowerCase();
      const mimeType: "image/jpeg" | "image/png" | "image/webp" =
        rawMime.includes("png")
          ? "image/png"
          : rawMime.includes("webp")
            ? "image/webp"
            : "image/jpeg";

      setIsPhotoBusy(true);
      const updated = await AccountService.uploadAvatar(
        {
          mimeType,
          base64Data: asset.base64,
          fileName: asset.fileName ?? undefined,
        },
        user
      );
      onProfileUpdated(updated);
      setStatusMsg("Profile photo updated.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to upload profile photo."
      );
    } finally {
      setIsPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setIsPhotoBusy(true);
    try {
      const updated = await AccountService.removeAvatar(user);
      onProfileUpdated(updated);
      setStatusMsg("Profile photo removed.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to remove profile photo."
      );
    } finally {
      setIsPhotoBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setErrorMsg("Display name is required.");
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSaving(true);
    try {
      const updated = await AccountService.updateProfile(
        {
          displayName: trimmedName,
          phoneNumber: phoneNumber.trim() ? phoneNumber.trim() : null,
          defaultDepartureCity: defaultCity.trim() ? defaultCity.trim() : null,
        },
        user
      );
      onProfileUpdated(updated);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to save profile details."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestEmailChange = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSaving(true);
    try {
      const res = await AccountService.requestEmailChange(
        { confirmCurrentEmail: confirmCurrentEmail.trim(), newEmail: newEmail.trim() },
        user
      );
      onProfileUpdated(res.profile);
      setAwaitingCode(true);
      setPreviewChallengeCode(res.previewVerificationCode ?? null);
      setStatusMsg(
        res.previewVerificationCode
          ? `Verification challenge generated (dev preview code: ${res.previewVerificationCode}).`
          : "Verification challenge initiated. Check your inbox to complete."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to initiate email update."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmEmailChange = async () => {
    setErrorMsg(null);
    setIsSaving(true);
    try {
      const updated = await AccountService.confirmEmailChange(
        verificationCode.trim(),
        user
      );
      onProfileUpdated(updated);
      setShowEmailChange(false);
      setAwaitingCode(false);
      setPreviewChallengeCode(null);
      setStatusMsg("Account email updated and verified.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Verification code check failed."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.background,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
            },
          ]}
        >
          <View
            style={[
              styles.header,
              {
                borderBottomColor: colors.border,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm + 4,
              },
            ]}
          >
            <Text style={[typography.h3, { color: colors.textPrimary, flex: 1 }]}>
              {t("editProfile.title")}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderRadius: radius.pill,
                  minWidth: sizes.touchTargetMin,
                  minHeight: sizes.touchTargetMin,
                },
              ]}
            >
              <X size={18} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
            keyboardShouldPersistTaps="handled"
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

            {/* Profile Picture Card */}
            <SurfaceCard style={{ alignItems: "center", gap: spacing.sm }}>
              {profile.avatarUrl ? (
                <Image
                  source={{ uri: profile.avatarUrl }}
                  style={[styles.avatarImg, { borderColor: colors.border }]}
                />
              ) : (
                <View
                  style={[
                    styles.avatarFallback,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={[typography.h2, { color: colors.onPrimary }]}>
                    {initials}
                  </Text>
                </View>
              )}

              <View style={styles.photoBtnRow}>
                <TouchableOpacity
                  onPress={handlePickPhoto}
                  disabled={isPhotoBusy}
                  style={[
                    styles.pillAction,
                    {
                      backgroundColor: colors.primarySoft,
                      borderRadius: radius.pill,
                      minHeight: sizes.touchTargetMin,
                    },
                  ]}
                >
                  <Camera size={15} color={colors.primary} />
                  <Text style={[typography.label, { color: colors.primary }]}>
                    {profile.avatarUrl
                      ? t("editProfile.replacePhoto")
                      : t("editProfile.uploadPhoto")}
                  </Text>
                </TouchableOpacity>

                {profile.avatarUrl && (
                  <TouchableOpacity
                    onPress={handleRemovePhoto}
                    disabled={isPhotoBusy}
                    style={[
                      styles.pillAction,
                      {
                        backgroundColor: colors.errorSoft,
                        borderRadius: radius.pill,
                        minHeight: sizes.touchTargetMin,
                      },
                    ]}
                  >
                    <Trash2 size={15} color={colors.error} />
                    <Text style={[typography.label, { color: colors.error }]}>
                      {t("editProfile.removePhoto")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              <Text
                style={[
                  typography.caption,
                  { color: colors.textMuted, textAlign: "center" },
                ]}
              >
                {t("editProfile.photoHint")}
              </Text>
            </SurfaceCard>

            {/* Core Identity Fields */}
            <SurfaceCard style={{ gap: spacing.sm }}>
              <View style={{ gap: 4 }}>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {t("editProfile.displayName")}
                </Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your name"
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
              </View>

              <View style={{ gap: 4 }}>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {t("editProfile.phone")}
                </Text>
                <TextInput
                  value={phoneNumber}
                  onChangeText={setPhoneNumber}
                  keyboardType="phone-pad"
                  placeholder="+91 98XXXXXXXX"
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
              </View>

              <View style={{ gap: 4 }}>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {t("editProfile.defaultDepartureCity")}
                </Text>
                <TextInput
                  value={defaultCity}
                  onChangeText={setDefaultCity}
                  placeholder="e.g. New Delhi"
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
              </View>

              <AppButton
                title={isSaving ? t("common.saving") : t("common.save")}
                onPress={handleSaveProfile}
                disabled={isSaving}
              />
            </SurfaceCard>

            {/* Email Address & Verified Change Flow */}
            <SurfaceCard style={{ gap: spacing.sm }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {t("editProfile.emailAddress")}
                  </Text>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {profile.email}
                  </Text>
                </View>
                {profile.emailVerified && (
                  <View style={[styles.rowGap, { gap: 4 }]}>
                    <CheckCircle2 size={14} color={colors.success} />
                    <Text style={[typography.caption, { color: colors.success }]}>
                      {t("common.verified")}
                    </Text>
                  </View>
                )}
              </View>

              {!user.isGuest && (
                <TouchableOpacity
                  onPress={() => setShowEmailChange((v) => !v)}
                  style={[
                    styles.pillAction,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderRadius: radius.md,
                      alignSelf: "flex-start",
                    },
                  ]}
                >
                  <Mail size={14} color={colors.primary} />
                  <Text style={[typography.caption, { color: colors.primary, fontWeight: "700" }]}>
                    {t("editProfile.changeEmail")}
                  </Text>
                </TouchableOpacity>
              )}

              {showEmailChange && !user.isGuest && (
                <View style={{ gap: spacing.xs + 2, marginTop: 4 }}>
                  <TextInput
                    value={confirmCurrentEmail}
                    onChangeText={setConfirmCurrentEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    placeholder="Confirm current email"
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
                    value={newEmail}
                    onChangeText={setNewEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    placeholder="New email address"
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
                    title={t("editProfile.requestVerificationCode")}
                    variant="secondary"
                    onPress={handleRequestEmailChange}
                    disabled={isSaving}
                  />

                  {awaitingCode && (
                    <>
                      {previewChallengeCode && (
                        <Text
                          style={[
                            typography.caption,
                            { color: colors.secondaryAccessibleText },
                          ]}
                        >
                          Dev verification challenge code: {previewChallengeCode}
                        </Text>
                      )}
                      <TextInput
                        value={verificationCode}
                        onChangeText={setVerificationCode}
                        placeholder={t("editProfile.verificationCode")}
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
                        title={t("editProfile.confirmEmailChange")}
                        onPress={handleConfirmEmailChange}
                        disabled={isSaving}
                      />
                    </>
                  )}
                </View>
              )}
            </SurfaceCard>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "90%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  closeBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  banner: {
    padding: 10,
  },
  avatarImg: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
  },
  avatarFallback: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  photoBtnRow: {
    flexDirection: "row",
    gap: 10,
  },
  pillAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowGap: {
    flexDirection: "row",
    alignItems: "center",
  },
});

