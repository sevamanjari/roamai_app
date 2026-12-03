import React from "react";
import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import { CheckCircle2, Circle, AlertCircle, Sparkles } from "lucide-react-native";
import SurfaceCard from "../SurfaceCard";
import AppButton from "../AppButton";
import type {
  GenerationJobDTO,
  GenerationJobStatus,
} from "../../types/aiItinerary";
import { useTheme } from "../../theme";

const BACKEND_STAGES: { key: GenerationJobStatus; label: string }[] = [
  { key: "queued", label: "Request queued" },
  { key: "preparing_context", label: "Preparing travel context & budget" },
  { key: "generating", label: "Generating personalized itinerary" },
  { key: "validating", label: "Validating schedule & constraints" },
];

const STAGE_ORDER: Record<GenerationJobStatus, number> = {
  queued: 0,
  preparing_context: 1,
  generating: 2,
  validating: 3,
  completed: 4,
  failed: -1,
  cancelled: -1,
};

interface GenerationProgressViewProps {
  job: GenerationJobDTO;
  pollingError: string | null;
  isRetrying: boolean;
  onRetry: () => void;
  onBackToReview: () => void;
}

/**
 * Displays real backend generation stages without fake progress percentages or ETA promises.
 */
export default function GenerationProgressView({
  job,
  pollingError,
  isRetrying,
  onRetry,
  onBackToReview,
}: GenerationProgressViewProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const isFailed = job.status === "failed" || job.status === "cancelled";
  const activeStageIdx = STAGE_ORDER[job.status] ?? 0;

  return (
    <SurfaceCard style={{ gap: spacing.md }}>
      <View
        style={[
          styles.aiBadge,
          {
            backgroundColor: colors.aiSoft,
            borderRadius: radius.pill,
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.xxs + 1,
          },
        ]}
      >
        <Sparkles size={sizes.icon.xs} color={colors.ai} />
        <Text style={[typography.caption, { color: colors.ai }]}>
          AI Itinerary Engine
        </Text>
      </View>

      {isFailed ? (
        <View style={[styles.statusHeader, { gap: spacing.xs }]}>
          <AlertCircle size={sizes.icon.lg} color={colors.error} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              Generation could not complete
            </Text>
            <Text
              style={[
                typography.body,
                { color: colors.textSecondary, marginTop: 4 },
              ]}
            >
              {job.error?.message ||
                "An unexpected issue occurred while generating your itinerary."}
            </Text>
          </View>
        </View>
      ) : (
        <View style={[styles.statusHeader, { gap: spacing.sm }]}>
          <ActivityIndicator size="small" color={colors.ai} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              {job.status === "completed"
                ? "Opening your itinerary..."
                : "Building your itinerary"}
            </Text>
            <Text
              style={[
                typography.body,
                { color: colors.textSecondary, marginTop: 2 },
              ]}
            >
              {job.stageLabel || "Processing request..."}
            </Text>
          </View>
        </View>
      )}

      {/* Real Backend Stages */}
      <View style={{ gap: spacing.sm }}>
        {BACKEND_STAGES.map((stage, idx) => {
          const isCompleted = !isFailed && activeStageIdx > idx;
          const isCurrent = !isFailed && activeStageIdx === idx;

          return (
            <View key={stage.key} style={[styles.stageRow, { gap: spacing.xs }]}>
              {isCompleted ? (
                <CheckCircle2 size={sizes.icon.sm} color={colors.success} />
              ) : isCurrent ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Circle size={sizes.icon.sm} color={colors.textMuted} />
              )}
              <Text
                style={[
                  typography.label,
                  {
                    color: isCompleted
                      ? colors.success
                      : isCurrent
                      ? colors.textPrimary
                      : colors.textMuted,
                  },
                ]}
              >
                {stage.label}
              </Text>
            </View>
          );
        })}
      </View>

      {Boolean(pollingError) && (
        <View
          style={[
            styles.errorNote,
            {
              backgroundColor: colors.warningSoft,
              borderRadius: radius.md,
              padding: spacing.sm,
            },
          ]}
        >
          <Text style={[typography.caption, { color: colors.warning }]}>
            {pollingError}
          </Text>
        </View>
      )}

      <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
        {(isFailed || Boolean(pollingError)) && (
          <AppButton
            title="Retry Generation"
            variant="primary"
            loading={isRetrying}
            onPress={onRetry}
          />
        )}
        <AppButton
          title="Back to Review"
          variant="outline"
          onPress={onBackToReview}
        />
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  aiBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
  },
  statusHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  stageRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  errorNote: {},
});
