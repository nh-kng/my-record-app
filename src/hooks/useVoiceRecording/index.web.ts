import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type UseVoiceRecordingProps,
  type UseVoiceRecordingResult,
} from "./types";

export type { RecordedAudio } from "./types";

const WEB_MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

const getSupportedMimeType = () => {
  if (typeof MediaRecorder === "undefined") {
    return "audio/webm";
  }

  return (
    WEB_MIME_TYPES.find((mimeType) =>
      MediaRecorder.isTypeSupported(mimeType),
    ) ?? "audio/webm"
  );
};

const getFileExtension = (mimeType: string) => {
  if (mimeType.includes("mp4") || mimeType.includes("aac")) {
    return "m4a";
  }
  if (mimeType.includes("ogg")) {
    return "ogg";
  }
  return "webm";
};

const WEB_MIME_TYPE = getSupportedMimeType();

const RECORDING_OPTIONS: RecordingOptions = {
  isMeteringEnabled: true,
  extension: `.${getFileExtension(WEB_MIME_TYPE)}`,
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 128000,
  android: {
    extension: ".m4a",
    outputFormat: "mpeg4",
    audioEncoder: "aac",
  },
  ios: {
    outputFormat: "mpeg4aac",
    audioQuality: 127,
  },
  web: {
    mimeType: WEB_MIME_TYPE,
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

  const revokeRecordingUrl = useCallback((uri: string | null) => {
    if (uri?.startsWith("blob:")) {
      URL.revokeObjectURL(uri);
    }
  }, []);

  const startRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!mountedRef.current || isRecorderActive()) {
          return;
        }

        try {
          const permissionResponse = await requestRecordingPermissionsAsync();
          if (!permissionResponse.granted || !mountedRef.current) {
            if (!permissionResponse.granted) {
              console.error("Permission to record was denied");
            }
            return;
          }

          await setRecordingAudioMode(true);
          await recorder.prepareToRecordAsync();
          if (!mountedRef.current) {
            await recorder.stop();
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

        let uri: string | null = null;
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

          uri = await waitForRecordingUri();
          console.log("Recording stopped, URI:", uri);
          if (!uri) {
            throw new Error("No recording URI available");
          }

          const response = await fetch(uri);
          const blob = await response.blob();
          const mimeType = blob.type || WEB_MIME_TYPE;
          onCreateVoiceMessageRef.current({
            blob,
            fileName: `recording.${getFileExtension(mimeType)}`,
            mimeType,
          });
        } catch (err) {
          console.error("Failed to stop recording:", err);
        } finally {
          revokeRecordingUrl(uri);
          if (mountedRef.current) {
            setIsProcessing(false);
            setIsPaused(false);
            onAudioLevelRef.current?.(0);
          }
        }
      }),
    [
      isRecorderActive,
      recorder,
      revokeRecordingUrl,
      runExclusive,
      waitForRecordingUri,
    ],
  );

  const cancelRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!isRecorderActive()) {
          return;
        }

        let uri: string | null = null;
        try {
          recordingIntentRef.current = false;
          pausedRef.current = false;
          if (mountedRef.current) {
            setIsRecording(false);
            setIsPaused(false);
          }
          await recorder.stop();
          uri = await waitForRecordingUri();
          await setRecordingAudioMode(false);
          console.log("Recording cancelled");
        } catch (err) {
          console.error("Failed to cancel recording:", err);
        } finally {
          revokeRecordingUrl(uri);
          if (mountedRef.current) {
            setIsPaused(false);
            onAudioLevelRef.current?.(0);
          }
        }
      }),
    [
      isRecorderActive,
      recorder,
      revokeRecordingUrl,
      runExclusive,
      waitForRecordingUri,
    ],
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
      const shouldStopRecorder = recordingIntentRef.current;
      recordingIntentRef.current = false;
      pausedRef.current = false;

      if (shouldStopRecorder) {
        void recorder
          .stop()
          .then(() => revokeRecordingUrl(recorder.uri))
          .catch(console.error);
      }
      void setRecordingAudioMode(false).catch(console.error);
    };
  }, [isRecorderActive, recorder, revokeRecordingUrl]);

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
