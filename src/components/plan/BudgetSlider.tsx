import React, { useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { Minus, Plus } from "lucide-react-native";
import { useTheme } from "../../theme";

interface BudgetSliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (nextValue: number) => void;
  formatLabel: (amount: number) => string;
}

/**
 * Pure React Native cross-platform slider with gesture scrubbing and +/- step buttons.
 */
export default function BudgetSlider({
  value,
  min,
  max,
  step,
  onChange,
  formatLabel,
}: BudgetSliderProps) {
  const { colors, typography, spacing, radius, sizes } = useTheme();
  const [trackWidth, setTrackWidth] = useState<number>(240);
  const trackRef = useRef<React.ComponentRef<typeof View>>(null);
  const trackLeftRef = useRef<number>(0);

  const clampedValue = Math.min(Math.max(value || min, min), max);
  const ratio = max > min ? (clampedValue - min) / (max - min) : 0;
  const thumbLeft = Math.max(
    0,
    Math.min(trackWidth - 22, ratio * (trackWidth - 22))
  );

  const updateFromPageX = (pageX: number) => {
    if (trackWidth <= 0) return;
    const relativeX = Math.max(
      0,
      Math.min(trackWidth, pageX - trackLeftRef.current)
    );
    const raw = min + (relativeX / trackWidth) * (max - min);
    const snapped = Math.round(raw / step) * step;
    onChange(Math.min(Math.max(snapped, min), max));
  };

  const handleResponderGrant = (evt: GestureResponderEvent) => {
    const pageX = evt.nativeEvent.pageX;
    trackRef.current?.measureInWindow((x: number) => {
      trackLeftRef.current = x;
      updateFromPageX(pageX);
    });
  };

  const handleResponderMove = (evt: GestureResponderEvent) => {
    updateFromPageX(evt.nativeEvent.pageX);
  };

  const handleLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  };

  return (
    <View>
      <View style={[styles.sliderRow, { gap: spacing.xs }]}>
        <TouchableOpacity
          onPress={() => onChange(Math.max(min, clampedValue - step))}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Decrease budget"
          style={[
            styles.stepBtn,
            {
              width: sizes.touchTargetMin,
              height: sizes.touchTargetMin,
              borderRadius: radius.md,
              borderColor: colors.border,
              backgroundColor: colors.background,
            },
          ]}
        >
          <Minus size={sizes.icon.sm} color={colors.textPrimary} />
        </TouchableOpacity>

        <View
          ref={trackRef}
          onLayout={handleLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={handleResponderGrant}
          onResponderMove={handleResponderMove}
          style={[styles.trackTouchArea, { minHeight: sizes.touchTargetMin }]}
        >
          <View
            style={[
              styles.trackBg,
              {
                backgroundColor: colors.surfaceMuted,
                borderRadius: radius.pill,
              },
            ]}
          >
            <View
              style={[
                styles.trackFill,
                {
                  width: `${Math.round(ratio * 100)}%` as `${number}%`,
                  backgroundColor: colors.primary,
                  borderRadius: radius.pill,
                },
              ]}
            />
          </View>
          <View
            style={[
              styles.thumb,
              {
                left: thumbLeft,
                backgroundColor: colors.primary,
                borderColor: colors.surface,
              },
            ]}
          />
        </View>

        <TouchableOpacity
          onPress={() => onChange(Math.min(max, clampedValue + step))}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Increase budget"
          style={[
            styles.stepBtn,
            {
              width: sizes.touchTargetMin,
              height: sizes.touchTargetMin,
              borderRadius: radius.md,
              borderColor: colors.border,
              backgroundColor: colors.background,
            },
          ]}
        >
          <Plus size={sizes.icon.sm} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      <View style={styles.rangeLabels}>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {formatLabel(min)}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {formatLabel(max)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sliderRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  stepBtn: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  trackTouchArea: {
    flex: 1,
    justifyContent: "center",
    position: "relative",
  },
  trackBg: {
    height: 8,
    width: "100%",
    overflow: "hidden",
  },
  trackFill: {
    height: "100%",
  },
  thumb: {
    position: "absolute",
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 3,
  },
  rangeLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 2,
  },
});
