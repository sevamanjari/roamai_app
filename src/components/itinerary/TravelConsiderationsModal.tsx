import React from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from "react-native";
import {
  X,
  ShieldAlert,
  AlertTriangle,
  FileCheck,
  Accessibility,
  CloudSun,
  Navigation,
  CheckCircle2,
} from "lucide-react-native";
import type { StoredItineraryDTO } from "../../types/aiItinerary";
import { categorizeTravelConsiderations } from "../../utils/itineraryHelpers";
import { useTheme } from "../../theme";

interface TravelConsiderationsModalProps {
  visible: boolean;
  record: StoredItineraryDTO;
  onClose: () => void;
}

export default function TravelConsiderationsModal({
  visible,
  record,
  onClose,
}: TravelConsiderationsModalProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const sections = categorizeTravelConsiderations(record);

  const renderSection = (
    title: string,
    items: string[],
    icon: React.ReactNode
  ) => {
    if (items.length === 0) return null;
    return (
      <View
        style={[
          styles.sectionCard,
          {
            backgroundColor: colors.background,
            borderColor: colors.divider,
            borderRadius: radius.md,
            padding: spacing.md,
            gap: spacing.xs,
          },
        ]}
      >
        <View style={[styles.sectionHeader, { gap: spacing.xs }]}>
          {icon}
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {title}
          </Text>
        </View>
        {items.map((text, idx) => (
          <Text
            key={`${title}-${idx}`}
            style={[typography.body, { color: colors.textSecondary }]}
          >
            • {text}
          </Text>
        ))}
      </View>
    );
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
              maxWidth: sizes.contentMaxWidth,
              width: "100%",
              alignSelf: "center",
            },
          ]}
        >
          <View
            style={[
              styles.header,
              {
                paddingHorizontal: spacing.screenPadding,
                paddingVertical: spacing.md,
                borderBottomColor: colors.divider,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Travel Considerations
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Advisories, permits, weather, roads & verification
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Close travel considerations"
              style={{
                width: sizes.touchTargetMin,
                height: sizes.touchTargetMin,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={sizes.icon.md} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{
              padding: spacing.screenPadding,
              gap: spacing.md,
            }}
            showsVerticalScrollIndicator={false}
          >
            {/* Non-Official Disclaimer */}
            <View
              style={[
                styles.disclaimerBanner,
                {
                  backgroundColor: colors.warningSoft,
                  borderRadius: radius.md,
                  padding: spacing.sm + 2,
                  gap: spacing.xs,
                },
              ]}
            >
              <AlertTriangle size={sizes.icon.sm} color={colors.warning} />
              <Text
                style={[typography.caption, { color: colors.textPrimary, flex: 1 }]}
              >
                These AI-generated notes are NOT official or live travel
                advisories. Always confirm permits, weather, road conditions, and
                local rules with official authorities before travelling.
              </Text>
            </View>

            {renderSection(
              "Important Verification Requirements",
              sections.verificationRequired,
              <CheckCircle2 size={sizes.icon.sm} color={colors.ai} />
            )}

            {renderSection(
              "Travel Advisories",
              sections.advisories,
              <ShieldAlert size={sizes.icon.sm} color={colors.warning} />
            )}

            {renderSection(
              "Permit & Entry Requirements",
              sections.permits,
              <FileCheck size={sizes.icon.sm} color={colors.primary} />
            )}

            {renderSection(
              "Accessibility Considerations",
              sections.accessibility,
              <Accessibility size={sizes.icon.sm} color={colors.secondary} />
            )}

            {renderSection(
              "Seasonal & Weather Considerations",
              sections.weatherAndSeason,
              <CloudSun size={sizes.icon.sm} color={colors.info} />
            )}

            {renderSection(
              "Road & Transport Limitations",
              sections.roadAndTransport,
              <Navigation size={sizes.icon.sm} color={colors.primary} />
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
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "88%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  disclaimerBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  sectionCard: {
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
});
