import {
  useVoiceRecording,
  type RecordedAudio,
} from "@/hooks/useVoiceRecording";
import React, {
  createContext,
  useCallback,
  useContext,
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

type VoiceNotesStateContextValue = {
  recordState: RecordState;
  elapsedMs: number;
  audioLevel: number;
  isGlobalWidgetVisible: boolean;
  lastAudio: RecordedAudio | null;

  startRecording: () => Promise<void>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  cancelRecording: () => Promise<void>;

  clearLastAudio: () => void;
  setElapsedMs: React.Dispatch<React.SetStateAction<number>>;
};

const VoiceNotesStateContext =
  createContext<VoiceNotesStateContextValue | null>(null);

export function VoiceNotesStateProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [lastAudio, setLastAudio] = useState<RecordedAudio | null>(null);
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
  } = useVoiceRecording({
    onCreateVoiceMessage: (audio) => {
      setLastAudio(audio);
    },
    onAudioLevel: (level) => {
      setAudioLevel(level);
    },
  });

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

  const clearLastAudio = useCallback(() => {
    setLastAudio(null);
  }, []);

  const value = useMemo(
    () => ({
      recordState,
      elapsedMs,
      audioLevel,
      isGlobalWidgetVisible,
      lastAudio,
      startRecording,
      pauseRecording,
      resumeRecording,
      stopRecording,
      cancelRecording,
      clearLastAudio,
      setElapsedMs,
    }),
    [
      recordState,
      elapsedMs,
      audioLevel,
      isGlobalWidgetVisible,
      lastAudio,
      startRecording,
      pauseRecording,
      resumeRecording,
      stopRecording,
      cancelRecording,
      clearLastAudio,
    ],
  );

  return (
    <VoiceNotesStateContext.Provider value={value}>
      {children}
    </VoiceNotesStateContext.Provider>
  );
}

export function useVoiceNotesState() {
  const context = useContext(VoiceNotesStateContext);

  if (!context) {
    throw new Error(
      "useVoiceNotesState must be used inside VoiceNotesStateProvider",
    );
  }

  return context;
}
