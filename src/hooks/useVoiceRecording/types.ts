export type RecordedAudio = {
  blob: Blob;
  fileName: string;
  mimeType: string;
};

export type UseVoiceRecordingProps = {
  onCreateVoiceMessage: (audio: RecordedAudio) => void;
  onAudioLevel?: (level: number) => void;
};

export type UseVoiceRecordingResult = {
  isRecording: boolean;
  isPaused: boolean;
  isProcessing: boolean;
  durationMillis: number;
  startRecording: () => Promise<void>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  cancelRecording: () => Promise<void>;
};
