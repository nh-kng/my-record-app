import {
  requestNotificationPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import {
  RecordingNotification,
  type NativeRecordingState,
} from "@/modules/recording-notification";
import type {
  RecordingChunk,
  RecordingSession,
  UseChunkRecordingProps,
  UseChunkRecordingResult,
} from "./types";

const DEFAULT_SAMPLE_RATE = 16000;
const DEFAULT_CHUNK_SECONDS = 30;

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

const createSession = (
  chunks: RecordingChunk[],
  createdAt: number,
  durationMillis: number,
  id: string,
): RecordingSession => ({
  id,
  chunks,
  playbackUris: chunks.map((chunk) => chunk.uri),
  createdAt,
  durationMillis,
  totalSizeBytes: chunks.reduce((total, chunk) => total + chunk.sizeBytes, 0),
});

const initialState: NativeRecordingState = {
  status: "idle",
  sessionId: null,
  startedAt: 0,
  durationMillis: 0,
  sampleRate: DEFAULT_SAMPLE_RATE,
  chunkSeconds: DEFAULT_CHUNK_SECONDS,
  nextSequence: 1,
  chunks: [],
  isActive: false,
  isPaused: false,
};

export function useAndroidChunkRecording({
  chunkSeconds = DEFAULT_CHUNK_SECONDS,
  onComplete,
  onAudioLevel,
}: UseChunkRecordingProps): UseChunkRecordingResult {
  const [nativeState, setNativeState] = useState(initialState);
  const [durationMillis, setDurationMillis] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const onCompleteRef = useRef(onComplete);
  const onAudioLevelRef = useRef(onAudioLevel);
  const operationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastCompletedIdRef = useRef<string | null>(null);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );
  const durationStartedAtRef = useRef(0);
  const durationBaseRef = useRef(0);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onAudioLevelRef.current = onAudioLevel;
  }, [onAudioLevel]);

  const stopDurationTimer = useCallback(() => {
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }
  }, []);

  const syncDuration = useCallback(
    (state: NativeRecordingState) => {
      const baseDuration = Math.max(0, Number(state.durationMillis) || 0);
      durationBaseRef.current = baseDuration;

      if (state.status !== "recording") {
        stopDurationTimer();
        durationStartedAtRef.current = 0;
        setDurationMillis(baseDuration);
        return;
      }

      durationStartedAtRef.current = Date.now();
      setDurationMillis(baseDuration);

      if (durationIntervalRef.current) {
        return;
      }

      durationIntervalRef.current = setInterval(() => {
        setDurationMillis(
          durationBaseRef.current + (Date.now() - durationStartedAtRef.current),
        );
      }, 250);
    },
    [stopDurationTimer],
  );

  const applyState = useCallback(
    (state: NativeRecordingState) => {
      setNativeState(state);
      setIsProcessing(state.status === "stopping");
      syncDuration(state);
      if (state.status !== "recording") {
        onAudioLevelRef.current?.(0);
      }
    },
    [syncDuration],
  );

  const maybeEmitCompleted = useCallback(
    (state: NativeRecordingState) => {
      if (state.status !== "completed" || !state.sessionId) {
        return;
      }
      if (lastCompletedIdRef.current === state.sessionId) {
        return;
      }
      lastCompletedIdRef.current = state.sessionId;
      onCompleteRef.current(
        createSession(
          state.chunks,
          state.startedAt,
          state.durationMillis,
          state.sessionId,
        ),
      );
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      if (Platform.OS !== "android") {
        return;
      }

      const [state, chunks] = await Promise.all([
        RecordingNotification.getState(),
        RecordingNotification.listChunks(),
      ]);

      if (cancelled) {
        return;
      }

      const hydratedState: NativeRecordingState = {
        ...state,
        chunks,
      };
      applyState(hydratedState);
      maybeEmitCompleted(hydratedState);
    };

    void hydrate().catch((error) => {
      console.error("Failed to hydrate Android recording state", error);
    });

    const removeState = RecordingNotification.addStateListener((state) => {
      applyState(state);
      maybeEmitCompleted(state);
    });
    const removeChunk = RecordingNotification.addChunkListener((chunk) => {
      setNativeState((current) => ({
        ...current,
        chunks: [...current.chunks.filter((item) => item.sequence !== chunk.sequence), chunk]
          .sort((left, right) => left.sequence - right.sequence),
      }));
    });
    const removeLevel = RecordingNotification.addLevelListener((level) => {
      onAudioLevelRef.current?.(level);
    });
    const removeCompleted = RecordingNotification.addCompletedListener(
      (session) => {
        lastCompletedIdRef.current = session.id;
        setIsProcessing(false);
        onAudioLevelRef.current?.(0);
        const nextState: NativeRecordingState = {
          status: "completed",
          sessionId: session.id,
          startedAt: session.createdAt,
          durationMillis: session.durationMillis,
          sampleRate: nativeState.sampleRate,
          chunkSeconds,
          nextSequence: session.chunks.length + 1,
          chunks: session.chunks,
          isActive: false,
          isPaused: false,
        };
        applyState(nextState);
        onCompleteRef.current(session);
      },
    );
    const removeError = RecordingNotification.addErrorListener((message) => {
      console.error(message);
      setIsProcessing(false);
      onAudioLevelRef.current?.(0);
    });

    return () => {
      cancelled = true;
      stopDurationTimer();
      removeState();
      removeChunk();
      removeLevel();
      removeCompleted();
      removeError();
    };
  }, [
    applyState,
    chunkSeconds,
    maybeEmitCompleted,
    nativeState.sampleRate,
    stopDurationTimer,
  ]);

  const runExclusive = useCallback((operation: () => Promise<void>) => {
    const next = operationQueueRef.current.catch(() => undefined).then(operation);
    operationQueueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  const startRecording = useCallback(
    () =>
      runExclusive(async () => {
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) {
          throw new Error("Microphone permission denied");
        }

        const notificationPermission =
          await requestNotificationPermissionsAsync();
        if (!notificationPermission.granted) {
          throw new Error("Notification permission denied");
        }

        lastCompletedIdRef.current = null;
        await setRecordingAudioMode(true);
        await RecordingNotification.startRecording({
          sampleRate: DEFAULT_SAMPLE_RATE,
          chunkSeconds,
        });
      }),
    [chunkSeconds, runExclusive],
  );

  const pauseRecording = useCallback(
    () =>
      runExclusive(async () => {
        await RecordingNotification.pauseRecording();
      }),
    [runExclusive],
  );

  const resumeRecording = useCallback(
    () =>
      runExclusive(async () => {
        await RecordingNotification.resumeRecording();
      }),
    [runExclusive],
  );

  const stopRecording = useCallback(
    () =>
      runExclusive(async () => {
        setIsProcessing(true);
        await RecordingNotification.stopRecording();
        await setRecordingAudioMode(false).catch(console.error);
      }),
    [runExclusive],
  );

  const cancelRecording = useCallback(
    () =>
      runExclusive(async () => {
        await RecordingNotification.cancelRecording();
        await setRecordingAudioMode(false).catch(console.error);
        lastCompletedIdRef.current = null;
        applyState(initialState);
      }),
    [applyState, runExclusive],
  );

  const clearSession = useCallback(
    () =>
      runExclusive(async () => {
        await RecordingNotification.clearSession();
        lastCompletedIdRef.current = null;
        applyState(initialState);
      }),
    [applyState, runExclusive],
  );

  return {
    isRecording: nativeState.status === "recording",
    isPaused: nativeState.status === "paused",
    isProcessing,
    durationMillis,
    chunks: nativeState.chunks,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    clearSession,
  };
}
