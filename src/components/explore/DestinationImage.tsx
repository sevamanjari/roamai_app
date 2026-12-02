import React, { useState } from "react";
import {
  View,
  Image,
  ActivityIndicator,
  StyleSheet,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Compass } from "lucide-react-native";
import { useTheme } from "../../theme";

interface DestinationImageProps {
  uri?: string;
  containerStyle?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
}

/**
 * Renders destination photography with a loading indicator and graceful error fallback.
 */
export default function DestinationImage({
  uri,
  containerStyle,
  imageStyle,
  accessibilityLabel,
}: DestinationImageProps) {
  const { colors, sizes } = useTheme();
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(uri));
  const [hasError, setHasError] = useState<boolean>(!uri);

  return (
    <View
      style={[
        styles.wrapper,
        { backgroundColor: colors.surfaceMuted },
        containerStyle,
      ]}
    >
      {hasError || !uri ? (
        <View style={styles.fallback}>
          <Compass size={sizes.icon.lg} color={colors.textMuted} />
        </View>
      ) : (
        <>
          <Image
            source={{ uri }}
            style={[styles.image, imageStyle]}
            resizeMode="cover"
            accessibilityLabel={accessibilityLabel}
            onLoad={() => setIsLoading(false)}
            onLoadEnd={() => setIsLoading(false)}
            onError={() => {
              setIsLoading(false);
              setHasError(true);
            }}
          />
          {isLoading && (
            <View
              style={[
                styles.loaderOverlay,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <ActivityIndicator size="small" color={colors.secondary} />
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
});
