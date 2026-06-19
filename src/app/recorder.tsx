import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { BottomTabInset, MaxContentWidth, Spacing } from "@/constants/theme";
import { useAudioPlayback } from "@/hooks/useAudioPlayback";
import {
  useVoiceRecording,
  type RecordedAudio,
} from "@/hooks/useVoiceRecording";
import { useTheme } from "@/hooks/use-theme";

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

type Status = "idle" | "recording" | "paused" | "processing" | "denied";

export default function RecorderScreen() {
  const theme = useTheme();
  const [lastAudio, setLastAudio] = useState<RecordedAudio | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isInBackground, setIsInBackground] = useState(false);
  const isRecordingRef = useRef(false);

  const {
    isRecording,
    isPaused,
    isProcessing,
    durationMillis,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecording({
    onCreateVoiceMessage: (audio) => {
      setLastAudio(audio);
    },
    onAudioLevel: (level) => {
      setAudioLevel(level);
    },
  });

  const playback = useAudioPlayback(lastAudio);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        setIsInBackground(false);
      } else if (isRecordingRef.current) {
        setIsInBackground(true);
      }
    });
    return () => subscription.remove();
  }, []);

  const handleStart = useCallback(async () => {
    setPermissionDenied(false);
    try {
      await startRecording();
    } catch {
      setPermissionDenied(true);
    }
  }, [startRecording]);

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
            accessibilityRole="button">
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

  const status: Status = isProcessing
    ? "processing"
    : isRecording
      ? "recording"
      : isPaused
        ? "paused"
        : "idle";

  const statusLabel: Record<Status, string> = {
    idle: "Ready to record",
    recording: "Recording",
    paused: "Paused",
    processing: "Saving…",
    denied: "Permission denied",
  };

  const statusColor: Record<Status, string> = {
    idle: theme.textSecondary,
    recording: "#E11D48",
    paused: "#F59E0B",
    processing: theme.textSecondary,
    denied: "#E11D48",
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle" style={styles.heading}>
          Recorder
        </ThemedText>

        {supportsBackgroundRecording && (
          <ThemedView
            type="backgroundElement"
            style={styles.backgroundBadge}>
            <SymbolView
              tintColor={isInBackground && isRecording ? "#E11D48" : theme.text}
              name={{
                ios:
                  isInBackground && isRecording ? "circle.fill" : "lock.shield",
                android: isInBackground && isRecording ? "circle" : "lock",
                web: "lock",
              }}
              size={14}
            />
            <ThemedText type="small">
              {isInBackground && isRecording
                ? "Recording in background"
                : "Background recording enabled"}
            </ThemedText>
          </ThemedView>
        )}

        <ThemedView type="backgroundElement" style={styles.statusCard}>
          <ThemedText type="small" style={{ color: statusColor[status] }}>
            {statusLabel[status].toUpperCase()}
          </ThemedText>
          <ThemedText type="title" style={styles.timer}>
            {formatDuration(durationMillis)}
          </ThemedText>

          <View
            style={[
              styles.meterTrack,
              { backgroundColor: theme.background },
            ]}>
            <View
              style={[
                styles.meterFill,
                {
                  backgroundColor:
                    status === "paused" ? "#F59E0B" : "#E11D48",
                  width: `${Math.max(2, audioLevel * 100)}%`,
                },
              ]}
            />
          </View>

          <ThemedText type="small" themeColor="textSecondary">
            Level: {Math.round(audioLevel * 100)}%
          </ThemedText>
        </ThemedView>

        <View style={styles.controls}>
          {status === "idle" && (
            <PrimaryButton
              onPress={handleStart}
              label="Start recording"
              iosIcon="mic.fill"
              androidIcon="mic"
            />
          )}

          {status === "recording" && (
            <View style={styles.controlsRow}>
              <SecondaryButton
                onPress={pauseRecording}
                label="Pause"
                iosIcon="pause.fill"
                androidIcon="pause"
              />
              <PrimaryButton
                onPress={stopRecording}
                label="Stop"
                iosIcon="stop.fill"
                androidIcon="stop"
              />
            </View>
          )}

          {status === "paused" && (
            <View style={styles.controlsRow}>
              <SecondaryButton
                onPress={resumeRecording}
                label="Resume"
                iosIcon="play.fill"
                androidIcon="play_arrow"
              />
              <PrimaryButton
                onPress={stopRecording}
                label="Stop"
                iosIcon="stop.fill"
                androidIcon="stop"
              />
            </View>
          )}

          {(status === "recording" || status === "paused") && (
            <Pressable
              onPress={cancelRecording}
              style={({ pressed }) => [
                styles.cancelButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button">
              <ThemedText type="smallBold" themeColor="textSecondary">
                Cancel recording
              </ThemedText>
            </Pressable>
          )}

          {status === "processing" && (
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={styles.processingLabel}>
              Saving recording…
            </ThemedText>
          )}
        </View>

        {lastAudio && status !== "processing" && (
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
                    opacity: !playback.isLoaded
                      ? 0.5
                      : pressed
                        ? 0.7
                        : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  playback.isPlaying ? "Pause playback" : "Play recording"
                }>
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
              {lastAudio.fileName}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {lastAudio.mimeType} · {formatBytes(lastAudio.blob.size)}
            </ThemedText>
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
      accessibilityRole="button">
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

function SecondaryButton({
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
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        { borderColor: theme.backgroundSelected },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button">
      <SymbolView
        tintColor={theme.text}
        name={{ ios: iosIcon, android: androidIcon, web: androidIcon }}
        size={18}
      />
      <ThemedText type="smallBold">{label}</ThemedText>
    </Pressable>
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
  statusCard: {
    alignItems: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.five,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.four,
  },
  timer: {
    fontVariant: ["tabular-nums"],
  },
  meterTrack: {
    width: "100%",
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
    marginTop: Spacing.two,
  },
  meterFill: {
    height: "100%",
    borderRadius: 4,
  },
  controls: {
    gap: Spacing.three,
  },
  controlsRow: {
    flexDirection: "row",
    gap: Spacing.three,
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
  secondaryButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.four,
    borderWidth: 1,
  },
  cancelButton: {
    alignSelf: "center",
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  processingLabel: {
    textAlign: "center",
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
  pressed: {
    opacity: 0.7,
  },
  body: {
    textAlign: "center",
  },
});
