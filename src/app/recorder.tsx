import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { BottomTabInset, MaxContentWidth, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useAudioChunkPlayback } from "@/hooks/useAudioChunkPlayback";
import { useRecordState } from "@/providers/recorder/RecordStateProvider";
import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const supportsBackgroundRecording =
  Platform.OS === "ios" || Platform.OS === "android";

const formatDuration = (durationMillis: number) => {
  const totalSeconds = Math.max(0, Math.floor(durationMillis / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds
    .toString()
    .padStart(2, "0")}`;
};

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`;
};

export default function RecorderScreen() {
  const theme = useTheme();
  const [permissionDenied, setPermissionDenied] = useState(false);

  const {
    recordState,
    elapsedMs,
    audioLevel,
    chunks,
    lastRecording,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    clearLastRecording,
  } = useRecordState();

  const handleStart = useCallback(async () => {
    setPermissionDenied(false);
    try {
      await startRecording();
    } catch {
      setPermissionDenied(true);
    }
  }, [startRecording]);

  const isRecording = recordState === "recording";
  const isPaused = recordState === "paused";
  const isProcessing = recordState === "stopping";
  const playback = useAudioChunkPlayback(
    lastRecording,
    chunks,
    isRecording || isPaused,
  );

  if (permissionDenied) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <ThemedText type="subtitle" style={styles.heading}>
            Microphone access required
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.body}>
            Allow microphone access in your device settings to record audio.
          </ThemedText>
          <Pressable
            onPress={handleStart}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
          >
            <SymbolView
              tintColor="#ffffff"
              name={{ ios: "mic.fill", android: "mic", web: "mic" }}
              size={20}
            />
            <ThemedText type="smallBold" style={styles.primaryButtonLabel}>
              Try again
            </ThemedText>
          </Pressable>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle" style={styles.heading}>
          Recorder
        </ThemedText>

        {supportsBackgroundRecording && (
          <ThemedView type="backgroundElement" style={styles.backgroundBadge}>
            <SymbolView
              tintColor={isRecording ? "#E11D48" : theme.text}
              name={{
                ios: isRecording ? "circle.fill" : "lock.shield",
                android: isRecording ? "circle" : "lock",
                web: "lock",
              }}
              size={14}
            />
            <ThemedText type="small">
              {isRecording
                ? "Recording in background"
                : "Background recording enabled"}
            </ThemedText>
          </ThemedView>
        )}

        {recordState === "idle" && (
          <PrimaryButton
            onPress={handleStart}
            label="Start recording"
            iosIcon="mic.fill"
            androidIcon="mic"
          />
        )}

        {isProcessing && (
          <ThemedView type="backgroundElement" style={styles.processingCard}>
            <ThemedText type="small" themeColor="textSecondary">
              Saving recording…
            </ThemedText>
          </ThemedView>
        )}

        {(isRecording || isPaused) && (
          <LiveRecordingNotification
            status={isPaused ? "paused" : "recording"}
            durationMillis={elapsedMs}
            audioLevel={audioLevel}
            onStop={stopRecording}
            onPause={pauseRecording}
            onResume={resumeRecording}
            onCancel={cancelRecording}
          />
        )}

        {(isRecording || isPaused || isProcessing || chunks.length > 0) && (
          <ThemedView type="backgroundElement" style={styles.chunkCard}>
            <View style={styles.chunkHeader}>
              <ThemedText type="smallBold">Recording chunks</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {chunks.length} ready
              </ThemedText>
            </View>
            <ScrollView
              style={styles.chunkScroll}
              contentContainerStyle={styles.chunkList}
              nestedScrollEnabled
            >
              {chunks.map((chunk) => (
                <View key={chunk.sequence} style={styles.chunkRow}>
                  <View style={styles.chunkIdentity}>
                    <View
                      style={[
                        styles.chunkDot,
                        {
                          backgroundColor: chunk.isFinal
                            ? "#E11D48"
                            : "#22C55E",
                        },
                      ]}
                    />
                    <ThemedText type="smallBold">
                      Chunk {chunk.sequence}
                    </ThemedText>
                  </View>
                  <View style={styles.chunkDetails}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatBytes(chunk.sizeBytes)} ·{" "}
                      {chunk.isFinal ? "Final" : "Ready"}
                    </ThemedText>
                    <Pressable
                      onPress={() => playback.toggleChunk(chunk)}
                      hitSlop={8}
                      style={({ pressed }) => [
                        styles.chunkPlayButton,
                        { backgroundColor: theme.backgroundSelected },
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={
                        playback.activeChunkSequence === chunk.sequence
                          ? `Pause chunk ${chunk.sequence}`
                          : `Play chunk ${chunk.sequence}`
                      }
                    >
                      <SymbolView
                        tintColor={theme.text}
                        name={{
                          ios:
                            playback.activeChunkSequence === chunk.sequence
                              ? "pause.fill"
                              : "play.fill",
                          android:
                            playback.activeChunkSequence === chunk.sequence
                              ? "pause"
                              : "play_arrow",
                          web:
                            playback.activeChunkSequence === chunk.sequence
                              ? "pause"
                              : "play_arrow",
                        }}
                        size={16}
                      />
                    </Pressable>
                  </View>
                </View>
              ))}
              {(isRecording || isPaused) && (
                <View style={styles.chunkRow}>
                  <View style={styles.chunkIdentity}>
                    <View style={[styles.chunkDot, styles.chunkDotPending]} />
                    <ThemedText type="smallBold">
                      Chunk {chunks.length + 1}
                    </ThemedText>
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {isPaused ? "Paused" : "Recording…"}
                  </ThemedText>
                </View>
              )}
            </ScrollView>
          </ThemedView>
        )}

        {lastRecording && !isProcessing && (
          <ThemedView type="backgroundElement" style={styles.lastCard}>
            <View style={styles.lastCardHeader}>
              <ThemedText type="smallBold">Last recording</ThemedText>
              <Pressable
                onPress={playback.toggle}
                hitSlop={8}
                disabled={!playback.isLoaded}
                style={({ pressed }) => [
                  styles.playButton,
                  {
                    backgroundColor: "#E11D48",
                    opacity: !playback.isLoaded ? 0.5 : pressed ? 0.7 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  playback.isPlaying ? "Pause playback" : "Play recording"
                }
              >
                <SymbolView
                  tintColor="#ffffff"
                  name={{
                    ios: playback.isPlaying ? "pause.fill" : "play.fill",
                    android: playback.isPlaying ? "pause" : "play_arrow",
                    web: playback.isPlaying ? "pause" : "play_arrow",
                  }}
                  size={20}
                />
              </Pressable>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              {formatDuration(lastRecording.durationMillis)} ·{" "}
              {lastRecording.chunks.length}{" "}
              {lastRecording.chunks.length === 1 ? "chunk" : "chunks"}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {formatBytes(lastRecording.totalSizeBytes)} total
            </ThemedText>
            <Pressable
              onPress={clearLastRecording}
              hitSlop={8}
              style={({ pressed }) => [
                styles.discardButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
            >
              <ThemedText type="small" themeColor="textSecondary">
                Discard
              </ThemedText>
            </Pressable>
          </ThemedView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function PrimaryButton({
  onPress,
  label,
  iosIcon,
  androidIcon,
}: {
  onPress: () => void;
  label: string;
  iosIcon: SFSymbol;
  androidIcon: AndroidSymbol;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
      accessibilityRole="button"
    >
      <SymbolView
        tintColor="#ffffff"
        name={{ ios: iosIcon, android: androidIcon, web: androidIcon }}
        size={20}
      />
      <ThemedText type="smallBold" style={styles.primaryButtonLabel}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const LIVE_NOTIFICATION_ACTIONS: readonly {
  iosIcon: SFSymbol;
  androidIcon: AndroidSymbol;
}[] = [
  { iosIcon: "stop.fill", androidIcon: "stop" },
  { iosIcon: "pause.fill", androidIcon: "pause" },
  { iosIcon: "xmark", androidIcon: "close" },
];

function LiveRecordingNotification({
  status,
  durationMillis,
  audioLevel,
  onStop,
  onPause,
  onResume,
  onCancel,
}: {
  status: "recording" | "paused";
  durationMillis: number;
  audioLevel: number;
  onStop: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;
  const isPaused = status === "paused";

  useEffect(() => {
    if (isPaused) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isPaused, pulse]);

  const dotOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.4, 1],
  });
  const dotScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.15],
  });

  const accentColor = isPaused ? "#F59E0B" : "#E11D48";
  const actions: {
    label: string;
    onPress: () => void;
    iosIcon: SFSymbol;
    androidIcon: AndroidSymbol;
    variant: "primary" | "secondary";
  }[] = [
    {
      label: "Stop",
      onPress: onStop,
      iosIcon: LIVE_NOTIFICATION_ACTIONS[0].iosIcon,
      androidIcon: LIVE_NOTIFICATION_ACTIONS[0].androidIcon,
      variant: "primary",
    },
    {
      label: isPaused ? "Resume" : "Pause",
      onPress: isPaused ? onResume : onPause,
      iosIcon: isPaused ? "play.fill" : LIVE_NOTIFICATION_ACTIONS[1].iosIcon,
      androidIcon: isPaused
        ? "play_arrow"
        : LIVE_NOTIFICATION_ACTIONS[1].androidIcon,
      variant: "secondary",
    },
    {
      label: "Cancel",
      onPress: onCancel,
      iosIcon: LIVE_NOTIFICATION_ACTIONS[2].iosIcon,
      androidIcon: LIVE_NOTIFICATION_ACTIONS[2].androidIcon,
      variant: "secondary",
    },
  ];

  return (
    <View
      style={[
        styles.liveNotification,
        {
          borderColor: accentColor,
          backgroundColor: theme.backgroundElement,
        },
      ]}
      accessibilityLiveRegion="polite"
      accessibilityLabel={
        isPaused
          ? `Recording paused at ${formatDuration(durationMillis)}`
          : `Recording live, ${formatDuration(durationMillis)}`
      }
    >
      <View style={[styles.liveAccentBar, { backgroundColor: accentColor }]} />

      <View style={styles.liveHeader}>
        <View style={styles.liveHeaderLeft}>
          <Animated.View
            style={[
              styles.liveDot,
              {
                backgroundColor: accentColor,
                opacity: dotOpacity,
                transform: [{ scale: dotScale }],
              },
            ]}
          />
          <ThemedText
            type="smallBold"
            style={[styles.liveBadge, { color: accentColor }]}
          >
            {isPaused ? "PAUSED" : "LIVE"}
          </ThemedText>
        </View>
        <ThemedText
          type="title"
          style={[styles.liveTimer, { color: theme.text }]}
        >
          {formatDuration(durationMillis)}
        </ThemedText>
      </View>

      <View style={[styles.meterTrack, { backgroundColor: theme.background }]}>
        <View
          style={[
            styles.meterFill,
            {
              backgroundColor: accentColor,
              width: `${Math.max(2, audioLevel * 100)}%`,
            },
          ]}
        />
      </View>

      <View style={styles.liveActions}>
        {actions.map((action) =>
          action.variant === "primary" ? (
            <Pressable
              key={action.label}
              onPress={action.onPress}
              style={({ pressed }) => [
                styles.liveActionButton,
                styles.liveActionPrimary,
                { backgroundColor: accentColor },
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <SymbolView
                tintColor="#ffffff"
                name={{
                  ios: action.iosIcon,
                  android: action.androidIcon,
                  web: action.androidIcon,
                }}
                size={18}
              />
              <ThemedText
                type="smallBold"
                style={styles.liveActionPrimaryLabel}
              >
                {action.label}
              </ThemedText>
            </Pressable>
          ) : (
            <Pressable
              key={action.label}
              onPress={action.onPress}
              style={({ pressed }) => [
                styles.liveActionButton,
                styles.liveActionSecondary,
                { borderColor: theme.backgroundSelected },
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <SymbolView
                tintColor={theme.text}
                name={{
                  ios: action.iosIcon,
                  android: action.androidIcon,
                  web: action.androidIcon,
                }}
                size={18}
              />
              <ThemedText type="smallBold">{action.label}</ThemedText>
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.three,
    maxWidth: MaxContentWidth,
    width: "100%",
    alignSelf: "center",
    gap: Spacing.four,
  },
  heading: {
    textAlign: "center",
    marginTop: Spacing.three,
  },
  backgroundBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: Spacing.four,
  },
  processingCard: {
    alignItems: "center",
    paddingVertical: Spacing.five,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.four,
  },
  chunkCard: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.four,
  },
  chunkHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chunkScroll: {
    maxHeight: 220,
  },
  chunkList: {
    gap: Spacing.one,
  },
  chunkRow: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  chunkIdentity: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  chunkDetails: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  chunkPlayButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  chunkDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chunkDotPending: {
    backgroundColor: "#F59E0B",
  },
  liveNotification: {
    position: "relative",
    borderRadius: Spacing.four,
    borderWidth: 1,
    paddingVertical: Spacing.four,
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
    overflow: "hidden",
  },
  liveAccentBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  liveHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  liveHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  liveDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  liveBadge: {
    letterSpacing: 1.2,
  },
  liveTimer: {
    fontVariant: ["tabular-nums"],
    fontSize: 36,
    lineHeight: 40,
    fontWeight: "600",
  },
  meterTrack: {
    width: "100%",
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  meterFill: {
    height: "100%",
    borderRadius: 4,
  },
  liveActions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  liveActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.four,
  },
  liveActionPrimary: {
    paddingHorizontal: Spacing.two,
  },
  liveActionPrimaryLabel: {
    color: "#ffffff",
  },
  liveActionSecondary: {
    borderWidth: 1,
  },
  primaryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    backgroundColor: "#E11D48",
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.four,
  },
  primaryButtonLabel: {
    color: "#ffffff",
  },
  lastCard: {
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Spacing.four,
  },
  lastCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  playButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  discardButton: {
    alignSelf: "flex-start",
    paddingVertical: Spacing.one,
  },
  pressed: {
    opacity: 0.7,
  },
  body: {
    textAlign: "center",
  },
});
