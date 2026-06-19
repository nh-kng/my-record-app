import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { useCallback, useEffect } from "react";

const recordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,

  // Important: default is cache. Cache can be deleted by OS.
  // Expo docs recommend document for persistent recordings.
  directory: "document" as const,
};

export function useBackgroundAudioRecorder() {
  const recorder = useAudioRecorder(recordingOptions);
  const recorderState = useAudioRecorderState(recorder);

  useEffect(() => {
    const setup = async () => {
      const permission = await AudioModule.requestRecordingPermissionsAsync();

      if (!permission.granted) {
        throw new Error("Microphone permission denied");
      }

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        allowsBackgroundRecording: true,
      });
    };

    setup();
  }, []);

  const startRecording = useCallback(async () => {
    await recorder.prepareToRecordAsync(recordingOptions);
    recorder.record();
  }, [recorder]);

  const stopRecording = useCallback(async () => {
    await recorder.stop();

    // Available after stop
    return recorder.uri;
  }, [recorder]);

  const pauseRecording = useCallback(() => {
    recorder.pause();
  }, [recorder]);

  return {
    recorder,
    recorderState,
    isRecording: recorderState.isRecording,
    durationSeconds: recorderState.durationMillis
      ? Math.floor(recorderState.durationMillis / 1000)
      : recorder.currentTime,
    uri: recorder.uri,
    startRecording,
    stopRecording,
    pauseRecording,
  };
}
