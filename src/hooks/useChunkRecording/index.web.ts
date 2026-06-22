import { useCallback, useEffect, useRef, useState } from "react";
import type {
  RecordingChunk,
  RecordingSession,
  UseChunkRecordingProps,
  UseChunkRecordingResult,
} from "./types";

export type { RecordingChunk, RecordingSession } from "./types";

const DEFAULT_CHUNK_SECONDS = 30;
const MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
];

const getMimeType = () =>
  MIME_TYPES.find((mimeType) => MediaRecorder.isTypeSupported(mimeType)) ?? "";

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
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [durationMillis, setDurationMillis] = useState(0);
  const [chunks, setChunks] = useState<RecordingChunk[]>([]);
  const chunksRef = useRef<RecordingChunk[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunkIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingIntentRef = useRef(false);
  const recordingActiveRef = useRef(false);
  const cancellingRef = useRef(false);
  const startedAtRef = useRef(0);
  const accumulatedMillisRef = useRef(0);
  const activeStartedAtRef = useRef(0);
  const operationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const onCompleteRef = useRef(onComplete);
  const onAudioLevelRef = useRef(onAudioLevel);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onAudioLevelRef.current = onAudioLevel;
  }, [onAudioLevel]);

  const runExclusive = useCallback((operation: () => Promise<void>) => {
    const next = operationQueueRef.current.catch(() => undefined).then(operation);
    operationQueueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  const stopDurationTimer = useCallback(() => {
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }
  }, []);

  const stopChunkTimer = useCallback(() => {
    if (chunkIntervalRef.current) {
      clearInterval(chunkIntervalRef.current);
      chunkIntervalRef.current = null;
    }
  }, []);

  const startDurationTimer = useCallback(() => {
    stopDurationTimer();
    activeStartedAtRef.current = Date.now();
    durationIntervalRef.current = setInterval(() => {
      setDurationMillis(
        accumulatedMillisRef.current +
          (Date.now() - activeStartedAtRef.current),
      );
    }, 250);
  }, [stopDurationTimer]);

  const stopMetering = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    void audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
    onAudioLevelRef.current?.(0);
  }, []);

  const startMetering = useCallback((stream: MediaStream) => {
    const AudioContextConstructor =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextConstructor) {
      return;
    }

    const context = new AudioContextConstructor();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    audioContextRef.current = context;

    const updateLevel = () => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        const normalized = (sample - 128) / 128;
        sum += normalized * normalized;
      }
      onAudioLevelRef.current?.(Math.min(1, Math.sqrt(sum / samples.length) * 4));
      animationFrameRef.current = requestAnimationFrame(updateLevel);
    };
    updateLevel();
  }, []);

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    stopMetering();
  }, [stopMetering]);

  const clearSessionInternal = useCallback(() => {
    for (const chunk of chunksRef.current) {
      URL.revokeObjectURL(chunk.uri);
    }
    chunksRef.current = [];
    setChunks([]);
  }, []);

  const appendChunk = useCallback((blob: Blob) => {
    if (blob.size === 0 || cancellingRef.current) {
      return;
    }
    const nextChunk: RecordingChunk = {
      sequence: chunksRef.current.length + 1,
      uri: URL.createObjectURL(blob),
      sizeBytes: blob.size,
      mimeType: blob.type || "audio/webm",
      createdAt: Date.now(),
      isFinal: false,
    };
    chunksRef.current = [...chunksRef.current, nextChunk];
    setChunks(chunksRef.current);
  }, []);

  const startMediaRecorder = useCallback(
    (stream: MediaStream) => {
      const mimeType = getMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : null),
        audioBitsPerSecond: 64000,
      });
      recorder.addEventListener("dataavailable", (event) => {
        appendChunk(event.data);
      });
      recorderRef.current = recorder;
      recorder.start();
    },
    [appendChunk],
  );

  const stopMediaRecorder = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      return;
    }
    await new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
      recorder.stop();
    });
    if (recorderRef.current === recorder) {
      recorderRef.current = null;
    }
  }, []);

  const rotateRecordingChunk = useCallback(
    async () => {
      if (!recordingActiveRef.current) {
        return;
      }
      // Timeslice blobs after the first lack WebM/MP4 initialization data.
      // Restarting MediaRecorder makes every emitted chunk independently playable.
      await stopMediaRecorder();
      const stream = streamRef.current;
      if (recordingActiveRef.current && stream) {
        startMediaRecorder(stream);
      }
    },
    [startMediaRecorder, stopMediaRecorder],
  );

  const startChunkTimer = useCallback(() => {
    stopChunkTimer();
    chunkIntervalRef.current = setInterval(() => {
      void runExclusive(rotateRecordingChunk);
    }, Math.max(1, chunkSeconds) * 1000);
  }, [chunkSeconds, rotateRecordingChunk, runExclusive, stopChunkTimer]);

  const startRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (recordingIntentRef.current) {
          return;
        }
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
          throw new Error("Audio recording is not supported in this browser");
        }

        clearSessionInternal();
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: 16000,
          },
        });
        streamRef.current = stream;
        cancellingRef.current = false;
        recordingIntentRef.current = true;
        recordingActiveRef.current = true;
        startedAtRef.current = Date.now();
        accumulatedMillisRef.current = 0;
        setDurationMillis(0);
        startMediaRecorder(stream);
        startChunkTimer();
        setIsRecording(true);
        setIsPaused(false);
        startDurationTimer();
        startMetering(stream);
      }),
    [
      clearSessionInternal,
      runExclusive,
      startChunkTimer,
      startDurationTimer,
      startMediaRecorder,
      startMetering,
    ],
  );

  const pauseRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!recordingIntentRef.current || !recordingActiveRef.current) {
          return;
        }
        recordingActiveRef.current = false;
        stopChunkTimer();
        await stopMediaRecorder();
        void audioContextRef.current?.suspend().catch(() => undefined);
        accumulatedMillisRef.current += Date.now() - activeStartedAtRef.current;
        stopDurationTimer();
        setDurationMillis(accumulatedMillisRef.current);
        setIsRecording(false);
        setIsPaused(true);
        onAudioLevelRef.current?.(0);
      }),
    [runExclusive, stopChunkTimer, stopDurationTimer, stopMediaRecorder],
  );

  const resumeRecording = useCallback(
    () =>
      runExclusive(async () => {
        const stream = streamRef.current;
        if (!recordingIntentRef.current || recordingActiveRef.current || !stream) {
          return;
        }
        recordingActiveRef.current = true;
        startMediaRecorder(stream);
        startChunkTimer();
        void audioContextRef.current?.resume().catch(() => undefined);
        setIsRecording(true);
        setIsPaused(false);
        startDurationTimer();
      }),
    [runExclusive, startChunkTimer, startDurationTimer, startMediaRecorder],
  );

  const stopRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!recordingIntentRef.current) {
          return;
        }
        setIsProcessing(true);
        try {
          recordingActiveRef.current = false;
          stopChunkTimer();
          if (!isPaused) {
            accumulatedMillisRef.current += Date.now() - activeStartedAtRef.current;
          }
          stopDurationTimer();
          await stopMediaRecorder();
          const finalChunks = chunksRef.current.map((chunk, index, all) => ({
            ...chunk,
            isFinal: index === all.length - 1,
          }));
          chunksRef.current = finalChunks;
          setChunks(finalChunks);
          setDurationMillis(accumulatedMillisRef.current);
          if (finalChunks.length > 0) {
            onCompleteRef.current(
              createSession(
                finalChunks,
                startedAtRef.current,
                accumulatedMillisRef.current,
              ),
            );
          }
        } finally {
          recordingIntentRef.current = false;
          recorderRef.current = null;
          setIsRecording(false);
          setIsPaused(false);
          setIsProcessing(false);
          releaseStream();
        }
      }),
    [
      isPaused,
      releaseStream,
      runExclusive,
      stopChunkTimer,
      stopDurationTimer,
      stopMediaRecorder,
    ],
  );

  const cancelRecording = useCallback(
    () =>
      runExclusive(async () => {
        if (!recordingIntentRef.current) {
          return;
        }
        cancellingRef.current = true;
        recordingActiveRef.current = false;
        try {
          stopChunkTimer();
          stopDurationTimer();
          await stopMediaRecorder();
          clearSessionInternal();
        } finally {
          recordingIntentRef.current = false;
          cancellingRef.current = false;
          recorderRef.current = null;
          setIsRecording(false);
          setIsPaused(false);
          setDurationMillis(0);
          releaseStream();
        }
      }),
    [
      clearSessionInternal,
      releaseStream,
      runExclusive,
      stopChunkTimer,
      stopDurationTimer,
      stopMediaRecorder,
    ],
  );

  const clearSession = useCallback(
    () => runExclusive(async () => clearSessionInternal()),
    [clearSessionInternal, runExclusive],
  );

  useEffect(
    () => () => {
      cancellingRef.current = true;
      recordingActiveRef.current = false;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
      }
      stopDurationTimer();
      stopChunkTimer();
      releaseStream();
      clearSessionInternal();
    }, [clearSessionInternal, releaseStream, stopChunkTimer, stopDurationTimer],
  );

  return {
    isRecording,
    isPaused,
    isProcessing,
    durationMillis,
    chunks,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    clearSession,
  };
}
