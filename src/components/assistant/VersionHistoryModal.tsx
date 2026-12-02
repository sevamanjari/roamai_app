import React, { useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { X, History, RotateCcw, CheckCircle2 } from "lucide-react-native";
import ConfirmDialog from "../plan/ConfirmDialog";
import { AssistantService } from "../../services/assistantService";
import type {
  ItineraryVersionDTO,
  StoredItineraryDTO,
} from "../../types/aiItinerary";
import type { AuthUser } from "../../types/navigation";
import { useTheme } from "../../theme";

interface VersionHistoryModalProps {
  visible: boolean;
  itineraryId: string;
  user?: AuthUser | null;
  initialVersions?: ItineraryVersionDTO[];
  onClose: () => void;
  onRestored: (result: {
    itineraryRecord: StoredItineraryDTO;
    versions: ItineraryVersionDTO[];
  }) => void;
}

export default function VersionHistoryModal({
  visible,
  itineraryId,
  user = null,
  initialVersions = [],
  onClose,
  onRestored,
}: VersionHistoryModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [versions, setVersions] = useState<ItineraryVersionDTO[]>(initialVersions);
  const [isLoading, setIsLoading] = useState(initialVersions.length === 0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [restoringTarget, setRestoringTarget] =
    useState<ItineraryVersionDTO | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    AssistantService.listVersions(itineraryId, user)
      .then((list) => {
        if (active) {
          setVersions(list);
          setErrorMsg(null);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof Error ? err.message : "Unable to load version history."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [itineraryId, user, visible]);

  const handleConfirmRestore = async () => {
    if (!restoringTarget) return;
    setIsRestoring(true);
    setErrorMsg(null);
    try {
      const res = await AssistantService.restoreVersion(
        itineraryId,
        restoringTarget.versionId,
        user
      );
      setVersions(res.versions);
      setRestoringTarget(null);
      onRestored({
        itineraryRecord: res.itineraryRecord,
        versions: res.versions,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to restore itinerary version."
      );
    } finally {
      setIsRestoring(false);
    }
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
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
            },
          ]}
        >
          <View
            style={[
              styles.header,
              {
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.md,
                borderBottomColor: colors.divider,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs, flex: 1 }}>
              <History size={sizes.icon.md} color={colors.primary} />
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Itinerary Version History
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close version history"
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={sizes.icon.md} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}
            showsVerticalScrollIndicator={false}
          >
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Restoring a previous version creates a new current version so no history or expenses are ever lost.
            </Text>

            {errorMsg ? (
              <Text style={[typography.caption, { color: colors.error }]}>
                {errorMsg}
              </Text>
            ) : null}

            {isLoading ? (
              <View style={{ paddingVertical: spacing.xl, alignItems: "center" }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : (
              versions.map((ver) => (
                <View
                  key={ver.versionId}
                  style={[
                    styles.versionCard,
                    {
                      backgroundColor: ver.isCurrent
                        ? colors.primarySoft
                        : colors.background,
                      borderColor: ver.isCurrent ? colors.primary : colors.border,
                      borderRadius: radius.md,
                      padding: spacing.sm,
                      gap: 4,
                    },
                  ]}
                >
                  <View style={styles.topRow}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={[typography.label, { color: colors.textPrimary }]}>
                        v{ver.versionNumber}
                      </Text>
                      {ver.isOriginal && (
                        <View
                          style={{
                            backgroundColor: colors.aiSoft,
                            borderRadius: radius.pill,
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                          }}
                        >
                          <Text style={[typography.caption, { color: colors.ai, fontWeight: "600" }]}>
                            Original AI Plan
                          </Text>
                        </View>
                      )}
                      {ver.isCurrent && (
                        <View
                          style={{
                            backgroundColor: colors.primary,
                            borderRadius: radius.pill,
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <CheckCircle2 size={11} color={colors.onPrimary} />
                          <Text style={[typography.caption, { color: colors.onPrimary, fontWeight: "600" }]}>
                            Current
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[typography.caption, { color: colors.textMuted }]}>
                      {new Date(ver.createdAt).toLocaleDateString()}
                    </Text>
                  </View>

                  <Text style={[typography.bodySm, { color: colors.textPrimary, fontWeight: "600" }]}>
                    {ver.modificationSummary}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {ver.modificationInstruction}
                    {ver.parentVersionNumber !== null
                      ? ` • From v${ver.parentVersionNumber}`
                      : ""}
                  </Text>

                  {!ver.isCurrent && (
                    <TouchableOpacity
                      onPress={() => setRestoringTarget(ver)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`Restore version ${ver.versionNumber}`}
                      style={[
                        styles.restoreBtn,
                        {
                          borderColor: colors.primary,
                          borderRadius: radius.sm,
                          marginTop: 6,
                          minHeight: 36,
                        },
                      ]}
                    >
                      <RotateCcw size={sizes.icon.xs} color={colors.primary} />
                      <Text style={[typography.label, { color: colors.primary }]}>
                        Restore as New Version
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>

      <ConfirmDialog
        visible={Boolean(restoringTarget)}
        title={`Restore v${restoringTarget?.versionNumber ?? ""}?`}
        message="This will create a new current itinerary version using that snapshot while preserving all expenses, settlements, notes, and version history."
        confirmLabel={isRestoring ? "Restoring..." : "Restore Version"}
        onCancel={() => setRestoringTarget(null)}
        onConfirm={handleConfirmRestore}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.52)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "84%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  versionCard: {
    borderWidth: 1,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  restoreBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
});
