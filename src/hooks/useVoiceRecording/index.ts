import {
  AudioQuality,
  IOSOutputFormat,
  requestNotificationPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from "expo-audio";
import { File } from "expo-file-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import {
  type UseVoiceRecordingProps,
  type UseVoiceRecordingResult,
} from "./types";

export type { RecordedAudio } from "./types";

const NATIVE_MIME_TYPE = "audio/mp4";
const NATIVE_FILE_NAME = "recording.m4a";

const RECORDING_OPTIONS: RecordingOptions = {
  isMeteringEnabled: true,
  extension: ".m4a",
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 128000,
  android: {
    extension: ".m4a",
    outputFormat: "mpeg4",
    audioEncoder: "aac",
  },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MAX,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: NATIVE_MIME_TYPE,
    bitsPerSecond: 128000,
  },
};

const setRecordingAudioMode = async (allowsRecording: boolean) => {
  await setAudioModeAsync({
    allowsRecording,
    playsInSilentMode: true,
    shouldPlayInBackground: false,
    shouldRouteThroughEarpiece: false,
    interruptionMode: "doNotMix",
    ...(allowsRecording ? { allowsBackgroundRecording: true } : null),
  });
};

const waitForActiveApp = async () => {
  if (AppState.currentState === "active") {
    return;
  }

  await new Promise<void>((resolve) => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        subscription.remove();
        resolve();
      }
    });

    setTimeout(() => {
      subscription.remove();
      resolve();
    }, 1500);
  });
};

export const useVoiceRecording = ({
  onCreateVoiceMessage,
  onAudioLevel,
}: UseVoiceRecordingProps): UseVoiceRecordingResult => {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 100);
  const recorderStateRef = useRef(recorderState);
  const recordingIntentRef = useRef(false);
  const pausedRef = useRef(false);
  const mountedRef = useRef(true);
  const operationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const onCreateVoiceMessageRef = useRef(onCreateVoiceMessage);
  const onAudioLevelRef = useRef(onAudioLevel);

  useEffect(() => {
    recorderStateRef.current = recorderState;
  }, [recorderState]);

  useEffect(() => {
    onCreateVoiceMessageRef.current = onCreateVoiceMessage;
  }, [onCreateVoiceMessage]);

  useEffect(() => {
    onAudioLevelRef.current = onAudioLevel;
  }, [onAudioLevel]);

  const runExclusive = useCallback((operation: () => Promise<void>) => {
    const nextOperation = operationQueueRef.current
      .catch(() => undefined)
      .then(operation);
    operationQueueRef.current = nextOperation.catch(() => undefined);
    return nextOperation;
  }, []);

  const isRecorderActive = useCallback(() => recordingIntentRef.current, []);

  const waitForRecordingUri = useCallback(async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const uri = recorder.uri || recorderStateRef.current.url || null;
      if (uri) {
        return uri;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return null;
  }, [recorder]);

  const startRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!mountedRef.current || isRecorderActive()) {
          return;
        }

        try {
          const permissionResponse = await requestRecordingPermissionsAsync();
          if (!permissionResponse.granted) {
            console.error("Permission to record was denied");
            return;
          }

          if (Platform.OS === "android") {
            const notificationPermission =
              await requestNotificationPermissionsAsync();
            if (!notificationPermission.granted) {
              console.error(
                "Notification permission is required for background recording",
              );
              return;
            }
          }

          await waitForActiveApp();
          if (!mountedRef.current) {
            return;
          }

          await setRecordingAudioMode(true);
          await recorder.prepareToRecordAsync();
          if (!mountedRef.current) {
            await setRecordingAudioMode(false);
            return;
          }

          recorder.record();
          recordingIntentRef.current = true;
          pausedRef.current = false;
          setIsRecording(true);
          setIsPaused(false);
          console.log("Started recording");
        } catch (err) {
          console.error("Failed to start recording:", err);
          recordingIntentRef.current = false;
          pausedRef.current = false;
          if (mountedRef.current) {
            setIsRecording(false);
            setIsPaused(false);
          }
          await setRecordingAudioMode(false).catch(console.error);
        }
      }),
    [isRecorderActive, recorder, runExclusive],
  );

  const pauseRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!isRecorderActive() || pausedRef.current) {
          return;
        }

        try {
          recorder.pause();
          pausedRef.current = true;
          if (mountedRef.current) {
            setIsRecording(false);
            setIsPaused(true);
            onAudioLevelRef.current?.(0);
          }
        } catch (err) {
          console.error("Failed to pause recording:", err);
        }
      }),
    [isRecorderActive, recorder, runExclusive],
  );

  const resumeRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!isRecorderActive() || !pausedRef.current) {
          return;
        }

        try {
          recorder.record();
          pausedRef.current = false;
          if (mountedRef.current) {
            setIsRecording(true);
            setIsPaused(false);
          }
        } catch (err) {
          console.error("Failed to resume recording:", err);
        }
      }),
    [isRecorderActive, recorder, runExclusive],
  );

  const stopRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!isRecorderActive()) {
          console.log("No recording to stop");
          return;
        }

        try {
          console.log("Stopping recording..");
          recordingIntentRef.current = false;
          pausedRef.current = false;
          if (mountedRef.current) {
            setIsRecording(false);
            setIsPaused(false);
            setIsProcessing(true);
          }

          await recorder.stop();
          await setRecordingAudioMode(false);

          const uri = await waitForRecordingUri();
          console.log("Recording stopped, URI:", uri);
          if (!uri) {
            throw new Error("No recording URI available");
          }

          const file = new File(uri);
          onCreateVoiceMessageRef.current({
            blob: file,
            fileName: NATIVE_FILE_NAME,
            mimeType: file.type || NATIVE_MIME_TYPE,
          });
        } catch (err) {
          console.error("Failed to stop recording:", err);
        } finally {
          if (mountedRef.current) {
            setIsProcessing(false);
            setIsPaused(false);
            onAudioLevelRef.current?.(0);
          }
        }
      }),
    [isRecorderActive, recorder, runExclusive, waitForRecordingUri],
  );

  const cancelRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!isRecorderActive()) {
          return;
        }

        try {
          recordingIntentRef.current = false;
          pausedRef.current = false;
          if (mountedRef.current) {
            setIsRecording(false);
            setIsPaused(false);
          }
          await recorder.stop();
          await setRecordingAudioMode(false);
          console.log("Recording cancelled");
        } catch (err) {
          console.error("Failed to cancel recording:", err);
        } finally {
          if (mountedRef.current) {
            setIsPaused(false);
            onAudioLevelRef.current?.(0);
          }
        }
      }),
    [isRecorderActive, recorder, runExclusive],
  );

  useEffect(() => {
    if (!isRecording || !recorderState.isRecording) {
      onAudioLevelRef.current?.(0);
      return;
    }

    if (recorderState.metering === undefined) {
      return;
    }

    const normalized = Math.min(
      1,
      Math.max(0, (recorderState.metering + 60) / 60),
    );
    onAudioLevelRef.current?.(normalized);
  }, [isRecording, recorderState.isRecording, recorderState.metering]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      recordingIntentRef.current = false;
      pausedRef.current = false;
      void setRecordingAudioMode(false).catch(console.error);
    };
  }, []);

  return {
    isRecording,
    isPaused,
    isProcessing,
    durationMillis: recorderStateRef.current.durationMillis,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
  };
};
