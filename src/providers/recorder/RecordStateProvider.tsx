import {
  useChunkRecording,
  type RecordingChunk,
  type RecordingSession,
} from "@/hooks/useChunkRecording";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type RecordState =
  | "idle"
  | "recording"
  | "paused"
  | "stopping"
  | "completed"
  | "error";

type RecordStateContextValue = {
  recordState: RecordState;
  elapsedMs: number;
  audioLevel: number;
  isGlobalWidgetVisible: boolean;
  chunks: RecordingChunk[];
  lastRecording: RecordingSession | null;

  startRecording: () => Promise<void>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  cancelRecording: () => Promise<void>;

  clearLastRecording: () => void;
  setElapsedMs: React.Dispatch<React.SetStateAction<number>>;
};

const RecordStateContext = createContext<RecordStateContextValue | null>(null);

export function RecordStateProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [lastRecording, setLastRecording] = useState<RecordingSession | null>(
    null,
  );
  const [audioLevel, setAudioLevel] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);

  const {
    isRecording,
    isPaused,
    isProcessing,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    chunks,
    clearSession,
    durationMillis,
  } = useChunkRecording({
    chunkSeconds: 30,
    onComplete: (session) => {
      setLastRecording(session);
    },
    onAudioLevel: (level) => {
      setAudioLevel(level);
    },
  });

  useEffect(() => {
    setElapsedMs(durationMillis);
  }, [durationMillis]);

  const recordState: RecordState = isProcessing
    ? "stopping"
    : isRecording
      ? "recording"
      : isPaused
        ? "paused"
        : "idle";

  const isGlobalWidgetVisible =
    recordState === "recording" ||
    recordState === "paused" ||
    recordState === "stopping";

  const handleStartRecording = useCallback(async () => {
    await startRecording();
    setLastRecording(null);
  }, [startRecording]);

  const clearLastRecording = useCallback(() => {
    setLastRecording(null);
    void clearSession().catch(console.error);
  }, [clearSession]);

  const value = useMemo(
    () => ({
      recordState,
      elapsedMs,
      audioLevel,
      isGlobalWidgetVisible,
      chunks,
      lastRecording,
      startRecording: handleStartRecording,
      pauseRecording,
      resumeRecording,
      stopRecording,
      cancelRecording,
      clearLastRecording,
      setElapsedMs,
    }),
    [
      recordState,
      elapsedMs,
      audioLevel,
      isGlobalWidgetVisible,
      chunks,
      lastRecording,
      handleStartRecording,
      pauseRecording,
      resumeRecording,
      stopRecording,
      cancelRecording,
      clearLastRecording,
    ],
  );

  return (
    <RecordStateContext.Provider value={value}>
      {children}
    </RecordStateContext.Provider>
  );
}

export function useRecordState() {
  const context = useContext(RecordStateContext);

  if (!context) {
    throw new Error("useRecordState must be used inside RecordStateProvider");
  }

  return context;
}
