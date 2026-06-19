import { useVoiceNotesState } from "@/components/pages/voice-notes/VoiceNotesStateProvider";
import {
  formatElapsedTime,
  useRecordingTimer,
} from "@/components/pages/voice-notes/useRecordingTimer";
import { useThemeTokens } from "@/components/theme/useThemeTokens";
import { ThemedText } from "@/components/themed-text";
import { useRecordingNotification } from "@/hooks/useRecordingNotification";
import { useRouter } from "expo-router";
import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import React, { useCallback } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const WIDGET_WIDTH = 200;
const WIDGET_HEIGHT = 60;
const EDGE_PADDING = 16;
const RECORDING_ACCENT = "#E11D48";
const PAUSED_ACCENT = "#F59E0B";

export function FloatingRecordingWidget() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const tokens = useThemeTokens();

  const {
    recordState,
    elapsedMs,
    isGlobalWidgetVisible,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    setElapsedMs,
  } = useVoiceNotesState();

  useRecordingTimer(recordState, setElapsedMs);

  const startX = width - WIDGET_WIDTH - EDGE_PADDING;
  const startY = insets.top + EDGE_PADDING;

  const translateX = useSharedValue(startX);
  const translateY = useSharedValue(startY);
  const savedX = useSharedValue(startX);
  const savedY = useSharedValue(startY);

  const isPaused = recordState === "paused";
  const isActive = isGlobalWidgetVisible;
  const accentColor = isPaused ? PAUSED_ACCENT : RECORDING_ACCENT;

  useRecordingNotification({
    isActive,
    isPaused,
    durationMillis: elapsedMs,
    onPause: pauseRecording,
    onResume: resumeRecording,
    onStop: stopRecording,
    onCancel: cancelRecording,
  });

  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      const maxX = width - WIDGET_WIDTH - EDGE_PADDING;
      const minY = insets.top + EDGE_PADDING;
      const maxY = height - WIDGET_HEIGHT - insets.bottom - EDGE_PADDING;
      translateX.value = Math.min(
        Math.max(savedX.value + event.translationX, EDGE_PADDING),
        maxX,
      );
      translateY.value = Math.min(
        Math.max(savedY.value + event.translationY, minY),
        maxY,
      );
    })
    .onEnd(() => {
      const minY = insets.top + EDGE_PADDING;
      const maxY = height - WIDGET_HEIGHT - insets.bottom - EDGE_PADDING;
      const centerX = translateX.value + WIDGET_WIDTH / 2;
      const shouldSnapLeft = centerX < width / 2;
      const nextX = shouldSnapLeft
        ? EDGE_PADDING
        : width - WIDGET_WIDTH - EDGE_PADDING;
      const nextY = Math.min(Math.max(translateY.value, minY), maxY);

      translateX.value = withSpring(nextX);
      translateY.value = withSpring(nextY);
      savedX.value = nextX;
      savedY.value = nextY;
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
    ],
  }));

  const handleOpenRecorder = useCallback(() => {
    router.push("/recorder");
  }, [router]);

  const handlePauseResume = useCallback(async () => {
    if (isPaused) {
      await resumeRecording();
    } else {
      await pauseRecording();
    }
  }, [isPaused, pauseRecording, resumeRecording]);

  if (!isGlobalWidgetVisible) {
    return null;
  }

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        pointerEvents="box-none"
        style={[styles.wrapper, animatedStyle]}
      >
        <Pressable
          onPress={handleOpenRecorder}
          style={({ pressed }) => [
            styles.container,
            {
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
              shadowColor: tokens.foreground,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <WidgetIconButton
            onPress={stopRecording}
            iosName="stop.fill"
            androidName="stop"
            webName="stop"
            color={accentColor}
            size={20}
            style={[styles.stopButton, { backgroundColor: tokens.surface, borderColor: accentColor }]}
            accessibilityLabel="Stop recording"
          />

          <View style={styles.content}>
            <WidgetIconButton
              onPress={handlePauseResume}
              iosName={isPaused ? "play.fill" : "pause.fill"}
              androidName={isPaused ? "play_arrow" : "pause"}
              webName={isPaused ? "play_arrow" : "pause"}
              color={accentColor}
              size={18}
              accessibilityLabel={
                isPaused ? "Resume recording" : "Pause recording"
              }
            />

            <View style={styles.timerGroup}>
              <View
                style={[styles.statusDot, { backgroundColor: accentColor }]}
              />
              <ThemedText
                type="small"
                style={[styles.timer, { color: tokens.foreground }]}
                numberOfLines={1}
              >
                {formatElapsedTime(elapsedMs)}
              </ThemedText>
            </View>

            <WidgetIconButton
              onPress={cancelRecording}
              iosName="xmark"
              androidName="close"
              webName="close"
              color={tokens.muted}
              size={17}
              accessibilityLabel="Cancel recording"
            />
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

function WidgetIconButton({
  onPress,
  iosName,
  androidName,
  webName,
  color,
  size = 18,
  style,
  accessibilityLabel,
}: {
  onPress: () => void;
  iosName: SFSymbol;
  androidName: AndroidSymbol;
  webName: AndroidSymbol;
  color: string;
  size?: number;
  style?: object;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      hitSlop={8}
      onPress={(event) => {
        event.stopPropagation();
        onPress();
      }}
      style={({ pressed }) => [
        styles.iconButton,
        style,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <SymbolView
        tintColor={color}
        name={{ ios: iosName, android: androidName, web: webName }}
        size={size}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 0,
    top: 0,
    zIndex: 9999,
    elevation: 9999,
  },
  container: {
    width: WIDGET_WIDTH,
    height: WIDGET_HEIGHT,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 62,
    paddingRight: 6,
    flexDirection: "row",
    alignItems: "center",
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  content: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stopButton: {
    position: "absolute",
    left: 5,
    width: 50,
    height: 50,
    borderRadius: 28,
    borderWidth: 2,
    zIndex: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  timerGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  timer: {
    fontSize: 14,
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.6,
  },
});
