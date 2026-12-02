import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Compass,
  User,
  Mail,
  Lock,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
} from "lucide-react-native";
import { useTheme } from "../theme";
import AuthTextField from "../components/AuthTextField";
import AppButton from "../components/AppButton";
import SurfaceCard from "../components/SurfaceCard";
import { validateEmail, validatePassword } from "../utils/validation";
import { AuthService } from "../services/authService";

export default function SignUpScreen({ onSignUpSuccess, onSignInPress }) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearError = () => {
    if (errorMessage) setErrorMessage("");
  };

  const validate = () => {
    if (!fullName.trim() || fullName.trim().length < 2) {
      return "Please enter your full name (at least 2 characters).";
    }
    const emailError = validateEmail(email);
    if (emailError) return emailError;

    const passwordError = validatePassword(password);
    if (passwordError) return passwordError;

    if (password !== confirmPassword) {
      return "Passwords do not match.";
    }
    return null;
  };

  const handleSignUp = async () => {
    setErrorMessage("");
    setStatusMessage("");

    const validationError = validate();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      const userPayload = await AuthService.register({
        name: fullName,
        email,
        password,
      });

      if (onSignUpSuccess) {
        onSignUpSuccess(userPayload);
      } else {
        setStatusMessage(`Account created for ${userPayload.name} (${userPayload.email})`);
      }
    } catch (err) {
      setErrorMessage(err?.message || "Unable to create account. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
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
            {/* Top Back Action */}
            {onSignInPress && (
              <TouchableOpacity
                style={[
                  styles.backButton,
                  {
                    minHeight: sizes.touchTargetMin,
                    paddingHorizontal: spacing.sm,
                    borderRadius: radius.md,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    marginBottom: spacing.md,
                  },
                ]}
                onPress={onSignInPress}
                activeOpacity={0.75}
              >
                <ArrowLeft size={sizes.icon.md - 2} color={colors.textPrimary} />
                <Text style={[typography.label, { color: colors.textPrimary }]}>
                  Back to Sign In
                </Text>
              </TouchableOpacity>
            )}

            {/* Brand Header */}
            <View style={[styles.brandSection, { marginBottom: spacing.lg }]}>
              <View
                style={[
                  styles.logoBadge,
                  {
                    backgroundColor: colors.primary,
                    borderRadius: radius.card,
                    marginBottom: spacing.sm,
                  },
                ]}
              >
                <Compass size={sizes.icon.xl} color={colors.onPrimary} />
              </View>

              <Text style={[typography.h1, { color: colors.textPrimary }]}>
                Create Account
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
                Join RoamAI to save custom trips and plan smarter journeys
              </Text>
            </View>

            {/* Sign Up Form Card */}
            <SurfaceCard>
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
                label="Full Name"
                icon={User}
                placeholder="Alex Morgan"
                value={fullName}
                onChangeText={(text) => {
                  setFullName(text);
                  clearError();
                }}
                autoCapitalize="words"
                textContentType="name"
                returnKeyType="next"
              />

              <AuthTextField
                label="Email"
                icon={Mail}
                placeholder="you@example.com"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  clearError();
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
                placeholder="At least 8 characters"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  clearError();
                }}
                isPassword
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="newPassword"
                returnKeyType="next"
              />

              <AuthTextField
                label="Confirm Password"
                icon={Lock}
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  clearError();
                }}
                isPassword
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="newPassword"
                returnKeyType="done"
                onSubmitEditing={handleSignUp}
              />

              <AppButton
                title="Create Account"
                onPress={handleSignUp}
                loading={isSubmitting}
                iconRight={<ArrowRight size={sizes.icon.md - 2} color={colors.onPrimary} />}
                style={{ marginTop: spacing.xs - 2 }}
              />
            </SurfaceCard>

            {/* Footer Link */}
            <View style={[styles.footerRow, { marginTop: spacing.md }]}>
              <Text style={[typography.body, { color: colors.textSecondary }]}>
                Already have an account?
              </Text>
              <TouchableOpacity
                onPress={onSignInPress}
                disabled={!onSignInPress}
                activeOpacity={0.7}
                style={[
                  styles.footerLinkBtn,
                  { minHeight: sizes.touchTargetMin, paddingHorizontal: spacing.xs },
                ]}
              >
                <Text style={[typography.label, { color: colors.primary }]}>
                  Sign In
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderWidth: 1,
    gap: 6,
  },
  brandSection: {
    alignItems: "center",
  },
  logoBadge: {
    width: 58,
    height: 58,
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
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  footerLinkBtn: {
    justifyContent: "center",
  },
});
