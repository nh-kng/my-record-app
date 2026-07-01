import {
  useAudioRecorderCore,
  type ChunkData,
} from "@asolerp/react-native-audio-chunk-recorder";
import {
  requestNotificationPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import type {
  RecordingChunk,
  RecordingSession,
  UseChunkRecordingProps,
  UseChunkRecordingResult,
} from "./types";

export type { RecordingChunk, RecordingSession } from "./types";

const DEFAULT_CHUNK_SECONDS = 30;
const FINAL_CHUNK_TIMEOUT_MS = 1500;

const sleep = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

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

const toFileUri = (path: string) =>
  path.startsWith("file://") ? path : `file://${path}`;

const createSession = (
  chunks: RecordingChunk[],
  createdAt: number,
  durationMillis: number,
): RecordingSession => ({
  id: `${createdAt}`,
  chunks,
  playbackUris: chunks.map((chunk) => chunk.uri),
  createdAt,
  durationMillis,
  totalSizeBytes: chunks.reduce((total, chunk) => total + chunk.sizeBytes, 0),
});

export function useChunkRecording({
  chunkSeconds = DEFAULT_CHUNK_SECONDS,
  onComplete,
  onAudioLevel,
}: UseChunkRecordingProps): UseChunkRecordingResult {
  const [chunks, setChunks] = useState<RecordingChunk[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const chunksRef = useRef<RecordingChunk[]>([]);
  const recordingIntentRef = useRef(false);
  const pausedRef = useRef(false);
  const cancellingRef = useRef(false);
  const startedAtRef = useRef(0);
  const operationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const onCompleteRef = useRef(onComplete);
  const onAudioLevelRef = useRef(onAudioLevel);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onAudioLevelRef.current = onAudioLevel;
  }, [onAudioLevel]);

  const handleChunkReady = useCallback((chunk: ChunkData) => {
    if (cancellingRef.current || !recordingIntentRef.current) {
      return;
    }

    const normalized: RecordingChunk = {
      sequence: chunk.sequence,
      uri: toFileUri(chunk.path),
      sizeBytes: chunk.size ?? 0,
      mimeType: Platform.OS === "android" ? "audio/wav" : "audio/mp4",
      createdAt: chunk.timestamp ?? Date.now(),
      isFinal: chunk.isLastChunk ?? false,
    };

    const nextChunks = [
      ...chunksRef.current.filter(
        (existing) => existing.sequence !== normalized.sequence,
      ),
      normalized,
    ].sort((left, right) => left.sequence - right.sequence);
    chunksRef.current = nextChunks;
    setChunks(nextChunks);
  }, []);

  const recorderOptions = useMemo(
    () => ({
      autoCheckPermissions: false,
      defaultRecordingOptions: {
        sampleRate: Platform.OS === "ios" ? 44100 : 16000,
        bitRate: 64000,
        chunkSeconds,
      },
      onChunkReady: handleChunkReady,
      onAudioLevel: (data: { level: number }) => {
        onAudioLevelRef.current?.(data.level);
      },
    }),
    [chunkSeconds, handleChunkReady],
  );

  const recorder = useAudioRecorderCore(recorderOptions);

  const runExclusive = useCallback((operation: () => Promise<void>) => {
    const next = operationQueueRef.current.catch(() => undefined).then(operation);
    operationQueueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  const clearSessionInternal = useCallback(async () => {
    chunksRef.current = [];
    setChunks([]);
    await recorder.clearAllChunkFiles();
  }, [recorder]);

  const startRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (recordingIntentRef.current) {
          return;
        }

        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) {
          throw new Error("Microphone permission denied");
        }
        if (Platform.OS === "android") {
          const notificationPermission =
            await requestNotificationPermissionsAsync();
          if (!notificationPermission.granted) {
            throw new Error("Notification permission denied");
          }
        }

        await recorder.checkPermissions();
        await clearSessionInternal();
        cancellingRef.current = false;
        startedAtRef.current = Date.now();
        try {
          await setRecordingAudioMode(true);
          await recorder.startRecording();
          recordingIntentRef.current = true;
          pausedRef.current = false;
        } catch (error) {
          await setRecordingAudioMode(false).catch(console.error);
          throw error;
        }
      }),
    [clearSessionInternal, recorder, runExclusive],
  );

  const pauseRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!recordingIntentRef.current || pausedRef.current) {
          return;
        }
        await recorder.pauseRecording();
        pausedRef.current = true;
        onAudioLevelRef.current?.(0);
      }),
    [recorder, runExclusive],
  );

  const resumeRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!recordingIntentRef.current || !pausedRef.current) {
          return;
        }
        await recorder.resumeRecording();
        pausedRef.current = false;
      }),
    [recorder, runExclusive],
  );

  const stopRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!recordingIntentRef.current) {
          return;
        }

        setIsProcessing(true);
        const chunkCountBeforeStop = chunksRef.current.length;
        try {
          await recorder.stopRecording();
          const waitStartedAt = Date.now();
          while (
            chunksRef.current.length === chunkCountBeforeStop &&
            Date.now() - waitStartedAt < FINAL_CHUNK_TIMEOUT_MS
          ) {
            await sleep(50);
          }

          const finalChunks = chunksRef.current.map((chunk, index, all) => ({
            ...chunk,
            isFinal: index === all.length - 1,
          }));
          chunksRef.current = finalChunks;
          setChunks(finalChunks);

          if (finalChunks.length > 0) {
            onCompleteRef.current(
              createSession(
                finalChunks,
                startedAtRef.current,
                Date.now() - startedAtRef.current,
              ),
            );
          }
        } finally {
          recordingIntentRef.current = false;
          pausedRef.current = false;
          setIsProcessing(false);
          await setRecordingAudioMode(false).catch(console.error);
          onAudioLevelRef.current?.(0);
        }
      }),
    [recorder, runExclusive],
  );

  const cancelRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!recordingIntentRef.current) {
          return;
        }
        cancellingRef.current = true;
        try {
          await recorder.stopRecording();
          await clearSessionInternal();
        } finally {
          recordingIntentRef.current = false;
          pausedRef.current = false;
          cancellingRef.current = false;
          await setRecordingAudioMode(false).catch(console.error);
          onAudioLevelRef.current?.(0);
        }
      }),
    [clearSessionInternal, recorder, runExclusive],
  );

  const clearSession = useCallback(
    () => runExclusive(clearSessionInternal),
    [clearSessionInternal, runExclusive],
  );

  return {
    isRecording: recorder.isRecording && !recorder.isPaused,
    isPaused: recorder.isPaused,
    isProcessing,
    durationMillis: recorder.recordingDuration * 1000,
    chunks,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    clearSession,
  };
}
