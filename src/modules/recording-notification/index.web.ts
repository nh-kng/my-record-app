export const RecordingNotification = {
  async startRecording(_options: { sampleRate: number; chunkSeconds: number }) {},
  async pauseRecording() {},
  async resumeRecording() {},
  async stopRecording() {},
  async cancelRecording() {},
  async clearSession() {},
  async getState() {
    return {
      status: "idle" as const,
      sessionId: null,
      startedAt: 0,
      durationMillis: 0,
      sampleRate: 16000,
      chunkSeconds: 30,
      nextSequence: 1,
      chunks: [],
      isActive: false,
      isPaused: false,
    };
  },
  async listChunks() {
    return [];
  },
  addStateListener(_listener: () => void): () => void {
    return () => undefined;
  },
  addChunkListener(_listener: () => void): () => void {
    return () => undefined;
  },
  addLevelListener(_listener: () => void): () => void {
    return () => undefined;
  },
  addCompletedListener(_listener: () => void): () => void {
    return () => undefined;
  },
  addErrorListener(_listener: () => void): () => void {
    return () => undefined;
  },
};
