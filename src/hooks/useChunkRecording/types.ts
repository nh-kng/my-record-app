export type RecordingChunk = {
  sequence: number;
  uri: string;
  sizeBytes: number;
  mimeType: string;
  createdAt: number;
  isFinal: boolean;
};

export type RecordingSession = {
  id: string;
  chunks: RecordingChunk[];
  playbackUris: string[];
  createdAt: number;
  durationMillis: number;
  totalSizeBytes: number;
};

export type UseChunkRecordingProps = {
  chunkSeconds?: number;
  onComplete: (session: RecordingSession) => void;
  onAudioLevel?: (level: number) => void;
};

export type UseChunkRecordingResult = {
  isRecording: boolean;
  isPaused: boolean;
  isProcessing: boolean;
  durationMillis: number;
  chunks: RecordingChunk[];
  startRecording: () => Promise<void>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  cancelRecording: () => Promise<void>;
  clearSession: () => Promise<void>;
};
