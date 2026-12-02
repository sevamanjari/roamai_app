import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  Modal,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Compass,
  Mail,
  Lock,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  X,
} from "lucide-react-native";
import { useTheme } from "../theme";
import AuthTextField from "../components/AuthTextField";
import AppButton from "../components/AppButton";
import SurfaceCard from "../components/SurfaceCard";
import { validateEmail, validatePassword } from "../utils/validation";
import { AuthService, TEST_CREDENTIALS } from "../services/authService";

const IS_DEV = typeof __DEV__ !== "undefined" && __DEV__;

export default function LoginScreen({
  onLoginSuccess,
  onSignUpPress,
  onGuestPress,
  onForgotPasswordPress,
}) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetStep, setResetStep] = useState("request");
  const [resetFeedback, setResetFeedback] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  const clearFeedback = () => {
    if (errorMessage) setErrorMessage("");
    if (statusMessage) setStatusMessage("");
  };

  const handleDevTestSignIn = async () => {
    setErrorMessage("");
    setStatusMessage("");
    setEmail(TEST_CREDENTIALS.email);
    setPassword(TEST_CREDENTIALS.password);
    setIsSubmitting(true);
    try {
      const userPayload = await AuthService.loginWithTestCredentials();
      if (onLoginSuccess) {
        onLoginSuccess(userPayload);
      } else {
        setStatusMessage(`Signed in as ${userPayload.email}`);
      }
    } catch (err) {
      setErrorMessage(
        err?.message || "Unable to reach backend for test login."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignIn = async () => {
    setErrorMessage("");
    setStatusMessage("");

    const validationError =
      validateEmail(email) || validatePassword(password, 1);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      const userPayload = await AuthService.login(email, password);

      if (onLoginSuccess) {
        onLoginSuccess(userPayload);
      } else {
        setStatusMessage(`Signed in as ${userPayload.email}`);
      }
    } catch (err) {
      setErrorMessage(err?.message || "Unable to sign in. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = () => {
    setErrorMessage("");
    if (onForgotPasswordPress) {
      onForgotPasswordPress(email.trim());
      return;
    }
    setResetEmail(email.trim());
    setResetCode("");
    setResetNewPassword("");
    setResetStep("request");
    setResetFeedback("");
    setShowResetModal(true);
  };

  const handleRequestResetCode = async () => {
    const emailErr = validateEmail(resetEmail);
    if (emailErr) {
      setResetFeedback(emailErr);
      return;
    }
    setResetBusy(true);
    setResetFeedback("");
    try {
      const res = await AuthService.requestPasswordReset(resetEmail);
      setResetStep("confirm");
      setResetFeedback(
        res?.previewResetCode
          ? `Reset code (dev preview): ${res.previewResetCode}`
          : res?.message || "Check your email for the 6-digit reset code."
      );
    } catch (err) {
      setResetFeedback(err?.message || "Unable to request password reset.");
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmReset = async () => {
    const pwdErr = validatePassword(resetNewPassword);
    if (pwdErr) {
      setResetFeedback(pwdErr);
      return;
    }
    setResetBusy(true);
    setResetFeedback("");
    try {
      await AuthService.confirmPasswordReset({
        email: resetEmail,
        resetCode,
        newPassword: resetNewPassword,
      });
      setShowResetModal(false);
      setStatusMessage("Password updated. You can now sign in.");
    } catch (err) {
      setResetFeedback(err?.message || "Unable to reset password.");
    } finally {
      setResetBusy(false);
    }
  };

  const handleGuestContinue = () => {
    setErrorMessage("");
    if (onGuestPress) {
      onGuestPress();
      return;
    }
    setStatusMessage("Continuing as guest.");
  };

  const handleSignUp = () => {
    setErrorMessage("");
    if (onSignUpPress) {
      onSignUpPress();
      return;
    }
    setStatusMessage("Sign-up screen is not connected yet.");
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingHorizontal: spacing.screenPadding,
              paddingVertical: spacing.xl,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.container, { maxWidth: sizes.authMaxWidth }]}>
            {/* Brand Header */}
            <View
              style={[styles.brandSection, { marginBottom: spacing.xl }]}
            >
              <View
                style={[
                  styles.logoBadge,
                  {
                    backgroundColor: colors.primary,
                    borderRadius: radius.card,
                    marginBottom: spacing.sm + 2,
                  },
                ]}
              >
                <Compass size={sizes.icon.xl} color={colors.onPrimary} />
              </View>

              <Text style={[typography.display, { color: colors.textPrimary }]}>
                RoamAI
              </Text>
              <Text
                style={[
                  typography.body,
                  styles.brandSubtitle,
                  {
                    color: colors.textSecondary,
                    marginTop: spacing.xs - 2,
                    paddingHorizontal: spacing.sm,
                  },
                ]}
              >
                Sign in to plan itineraries and access your saved trips
              </Text>
            </View>

            {/* Login Form Card */}
            <SurfaceCard>
              <Text
                style={[
                  typography.h2,
                  { color: colors.textPrimary, marginBottom: spacing.md },
                ]}
              >
                Welcome back
              </Text>

              {Boolean(errorMessage) && (
                <View
                  style={[
                    styles.feedbackBanner,
                    {
                      backgroundColor: colors.errorSoft,
                      borderRadius: radius.md,
                      paddingHorizontal: spacing.sm,
                      paddingVertical: spacing.sm - 2,
                      marginBottom: spacing.sm + 2,
                    },
                  ]}
                >
                  <AlertCircle size={sizes.icon.sm} color={colors.error} />
                  <Text
                    style={[
                      typography.label,
                      styles.feedbackText,
                      { color: colors.error },
                    ]}
                  >
                    {errorMessage}
                  </Text>
                </View>
              )}

              {Boolean(statusMessage) && (
                <View
                  style={[
                    styles.feedbackBanner,
                    {
                      backgroundColor: colors.successSoft,
                      borderRadius: radius.md,
                      paddingHorizontal: spacing.sm,
                      paddingVertical: spacing.sm - 2,
                      marginBottom: spacing.sm + 2,
                    },
                  ]}
                >
                  <CheckCircle2 size={sizes.icon.sm} color={colors.success} />
                  <Text
                    style={[
                      typography.label,
                      styles.feedbackText,
                      { color: colors.success },
                    ]}
                  >
                    {statusMessage}
                  </Text>
                </View>
              )}

              <AuthTextField
                label="Email"
                icon={Mail}
                placeholder="you@example.com"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  clearFeedback();
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
                returnKeyType="next"
              />

              <AuthTextField
                label="Password"
                icon={Lock}
                placeholder="Enter your password"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  clearFeedback();
                }}
                isPassword
                rightLabel="Forgot password?"
                onRightLabelPress={handleForgotPassword}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="password"
                returnKeyType="done"
                onSubmitEditing={handleSignIn}
              />

              <AppButton
                title="Sign In"
                onPress={handleSignIn}
                loading={isSubmitting}
                iconRight={<ArrowRight size={sizes.icon.md - 2} color={colors.onPrimary} />}
                style={{ marginTop: spacing.xs - 2 }}
              />

              {IS_DEV && (
                <View
                  style={[
                    styles.testCredsBox,
                    {
                      marginTop: spacing.md,
                      padding: spacing.sm,
                      borderRadius: radius.md,
                      backgroundColor: colors.infoSoft,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.testCredsHeader}>
                    <KeyRound size={sizes.icon.xs} color={colors.info} />
                    <Text style={[typography.caption, { color: colors.info }]}>
                      Dev Quick Sign In
                    </Text>
                  </View>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Email: {TEST_CREDENTIALS.email}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Password: {TEST_CREDENTIALS.password}
                  </Text>
                  <TouchableOpacity
                    style={[
                      styles.fillCredsBtn,
                      {
                        minHeight: sizes.touchTargetMin,
                        marginTop: spacing.xs,
                        paddingHorizontal: spacing.sm,
                        borderRadius: radius.sm,
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={handleDevTestSignIn}
                    activeOpacity={0.75}
                  >
                    <Text style={[typography.label, { color: colors.primary }]}>
                      Sign In With Test Account
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <View
                style={[
                  styles.dividerRow,
                  { marginVertical: spacing.md, gap: spacing.sm - 2 },
                ]}
              >
                <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                <Text
                  style={[
                    typography.caption,
                    styles.dividerText,
                    { color: colors.textMuted },
                  ]}
                >
                  or
                </Text>
                <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              </View>

              <AppButton
                title="Continue as Guest"
                variant="outline"
                onPress={handleGuestContinue}
              />
            </SurfaceCard>

            {/* Footer Link */}
            <View style={[styles.footerRow, { marginTop: spacing.md }]}>
              <Text style={[typography.body, { color: colors.textSecondary }]}>
                Don&apos;t have an account?
              </Text>
              <TouchableOpacity
                onPress={handleSignUp}
                activeOpacity={0.7}
                style={[
                  styles.footerLinkBtn,
                  { minHeight: sizes.touchTargetMin, paddingHorizontal: spacing.xs },
                ]}
              >
                <Text style={[typography.label, { color: colors.primary }]}>
                  Sign Up
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={showResetModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowResetModal(false)}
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
            <View style={styles.modalHeader}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Reset Password
              </Text>
              <TouchableOpacity onPress={() => setShowResetModal(false)}>
                <X size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            {Boolean(resetFeedback) && (
              <Text style={[typography.bodySm, { color: colors.info }]}>
                {resetFeedback}
              </Text>
            )}

            <TextInput
              value={resetEmail}
              onChangeText={setResetEmail}
              placeholder="Account email"
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              style={[
                styles.modalInput,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                },
              ]}
            />

            {resetStep === "confirm" && (
              <>
                <TextInput
                  value={resetCode}
                  onChangeText={setResetCode}
                  placeholder="6-digit reset code"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  style={[
                    styles.modalInput,
                    {
                      color: colors.textPrimary,
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    },
                  ]}
                />
                <TextInput
                  value={resetNewPassword}
                  onChangeText={setResetNewPassword}
                  placeholder="New password (at least 8 characters)"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  autoCapitalize="none"
                  style={[
                    styles.modalInput,
                    {
                      color: colors.textPrimary,
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    },
                  ]}
                />
              </>
            )}

            <AppButton
              title={
                resetBusy
                  ? "Please wait..."
                  : resetStep === "request"
                    ? "Send Reset Code"
                    : "Update Password"
              }
              onPress={
                resetStep === "request"
                  ? handleRequestResetCode
                  : handleConfirmReset
              }
              loading={resetBusy}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
  },
  container: {
    width: "100%",
    alignSelf: "center",
  },
  brandSection: {
    alignItems: "center",
  },
  logoBadge: {
    width: 60,
    height: 60,
    alignItems: "center",
    justifyContent: "center",
  },
  brandSubtitle: {
    textAlign: "center",
  },
  feedbackBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  feedbackText: {
    flex: 1,
  },
  testCredsBox: {
    borderWidth: 1,
  },
  testCredsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  fillCredsBtn: {
    alignSelf: "flex-start",
    justifyContent: "center",
    borderWidth: 1,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    textTransform: "uppercase",
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  footerLinkBtn: {
    justifyContent: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "82%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalInput: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});
