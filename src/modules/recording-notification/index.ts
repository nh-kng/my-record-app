import type {
  RecordingChunk,
  RecordingSession,
} from "@/hooks/useChunkRecording/types";
import { NativeEventEmitter, NativeModules, Platform } from "react-native";

export type NativeRecordingStatus =
  | "idle"
  | "recording"
  | "paused"
  | "stopping"
  | "completed"
  | "cancelled"
  | "error";

export type NativeRecordingState = {
  status: NativeRecordingStatus;
  sessionId: string | null;
  startedAt: number;
  durationMillis: number;
  sampleRate: number;
  chunkSeconds: number;
  nextSequence: number;
  chunks: RecordingChunk[];
  isActive: boolean;
  isPaused: boolean;
};

type RecordingNotificationNativeModule = {
  startRecording: (options: {
    sampleRate: number;
    chunkSeconds: number;
  }) => Promise<void>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  cancelRecording: () => Promise<void>;
  clearSession: () => Promise<void>;
  getState: () => Promise<NativeRecordingState>;
  listChunks: () => Promise<RecordingChunk[]>;
  addListener: (eventName: string) => void;
  removeListeners: (count: number) => void;
};

const STATE_EVENT = "RecordingState";
const CHUNK_EVENT = "RecordingChunk";
const LEVEL_EVENT = "RecordingLevel";
const COMPLETED_EVENT = "RecordingCompleted";
const ERROR_EVENT = "RecordingError";

const nativeModule = (NativeModules.RecordingNotification ??
  null) as RecordingNotificationNativeModule | null;

const emitter =
  Platform.OS === "android" && nativeModule
    ? new NativeEventEmitter(NativeModules.RecordingNotification)
    : null;

const normalizeChunk = (chunk: RecordingChunk & { path?: string }): RecordingChunk => ({
  sequence: Number(chunk.sequence),
  uri: chunk.uri,
  sizeBytes: Number(chunk.sizeBytes),
  mimeType: chunk.mimeType,
  createdAt: Number(chunk.createdAt),
  isFinal: Boolean(chunk.isFinal),
});

const normalizeSession = (session: RecordingSession): RecordingSession => ({
  ...session,
  createdAt: Number(session.createdAt),
  durationMillis: Number(session.durationMillis),
  totalSizeBytes: Number(session.totalSizeBytes),
  chunks: session.chunks.map(normalizeChunk),
  playbackUris: session.playbackUris.map(String),
});

const normalizeState = (
  state: NativeRecordingState | null | undefined,
): NativeRecordingState => ({
  status: state?.status ?? "idle",
  sessionId: state?.sessionId ?? null,
  startedAt: Number(state?.startedAt ?? 0),
  durationMillis: Number(state?.durationMillis ?? 0),
  sampleRate: Number(state?.sampleRate ?? 16000),
  chunkSeconds: Number(state?.chunkSeconds ?? 30),
  nextSequence: Number(state?.nextSequence ?? 1),
  chunks: Array.isArray(state?.chunks) ? state.chunks.map(normalizeChunk) : [],
  isActive: Boolean(state?.isActive),
  isPaused: Boolean(state?.isPaused),
});

const addListener = <T,>(
  eventName: string,
  listener: (value: T) => void,
): (() => void) => {
  if (!emitter) {
    return () => undefined;
  }

  const subscription = emitter.addListener(eventName, (payload: T) => {
    listener(payload);
  });
  return () => subscription.remove();
};

export const RecordingNotification = {
  async startRecording(options: { sampleRate: number; chunkSeconds: number }) {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    await nativeModule.startRecording(options);
  },

  async pauseRecording() {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    await nativeModule.pauseRecording();
  },

  async resumeRecording() {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    await nativeModule.resumeRecording();
  },

  async stopRecording() {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    await nativeModule.stopRecording();
  },

  async cancelRecording() {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    await nativeModule.cancelRecording();
  },

  async clearSession() {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    await nativeModule.clearSession();
  },

  async getState() {
    if (Platform.OS !== "android" || !nativeModule) {
      return normalizeState(null);
    }
    return normalizeState(await nativeModule.getState());
  },

  async listChunks() {
    if (Platform.OS !== "android" || !nativeModule) {
      return [] as RecordingChunk[];
    }
    const chunks = await nativeModule.listChunks();
    return chunks.map(normalizeChunk);
  },

  addStateListener(listener: (state: NativeRecordingState) => void) {
    return addListener<NativeRecordingState>(STATE_EVENT, (state) => {
      listener(normalizeState(state));
    });
  },

  addChunkListener(listener: (chunk: RecordingChunk) => void) {
    return addListener<RecordingChunk>(CHUNK_EVENT, (chunk) => {
      listener(normalizeChunk(chunk));
    });
  },

  addLevelListener(listener: (level: number) => void) {
    return addListener<{ level?: number }>(LEVEL_EVENT, (payload) => {
      listener(Number(payload?.level ?? 0));
    });
  },

  addCompletedListener(listener: (session: RecordingSession) => void) {
    return addListener<RecordingSession>(COMPLETED_EVENT, (session) => {
      listener(normalizeSession(session));
    });
  },

  addErrorListener(listener: (message: string) => void) {
    return addListener<{ message?: string }>(ERROR_EVENT, (payload) => {
      listener(payload?.message ?? "Recording failed");
    });
  },
};
