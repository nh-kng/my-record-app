import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SELECTED_MICROPHONE_STORAGE_KEY,
  type Microphone,
  type MicrophoneStatus,
} from "./types";

export type { Microphone, MicrophoneStatus };

const log = (...args: unknown[]) =>
  console.log("[useMicrophoneSelection]", ...args);
const error = (...args: unknown[]) =>
  console.error("[useMicrophoneSelection]", ...args);

const setRecordingAudioMode = async (allowsRecording: boolean) => {
  await setAudioModeAsync({
    allowsRecording,
    playsInSilentMode: true,
    shouldPlayInBackground: false,
    shouldRouteThroughEarpiece: false,
    interruptionMode: "doNotMix",
  });
};

export function useMicrophoneSelection() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [microphones, setMicrophones] = useState<Microphone[]>([]);
  const [selectedMicrophoneId, setSelectedMicrophoneIdState] =
    useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState<boolean | null>(
    null,
  );
  const [isInitialized, setIsInitialized] = useState(false);
  const [microphoneStatus, setMicrophoneStatus] =
    useState<MicrophoneStatus>("idle");
  const isPreparedRef = useRef(false);

  const persistSelectedMicrophoneId = useCallback(
    async (microphoneId: string) => {
      try {
        await AsyncStorage.setItem(
          SELECTED_MICROPHONE_STORAGE_KEY,
          microphoneId,
        );
      } catch (err) {
        log("Unable to persist selected microphone", err);
      }
    },
    [],
  );

  const prepareRecorder = useCallback(async () => {
    if (isPreparedRef.current) {
      return;
    }

    await setRecordingAudioMode(true);
    await recorder.prepareToRecordAsync();
    isPreparedRef.current = true;
  }, [recorder]);

  const getCurrentInputId = useCallback(async () => {
    try {
      const currentInput = await recorder.getCurrentInput();
      return currentInput?.uid || "";
    } catch (err) {
      log("Unable to read current microphone input", err);
      return "";
    }
  }, [recorder]);

  const selectNativeInput = useCallback(
    async (microphoneId: string) => {
      await prepareRecorder();
      recorder.setInput(microphoneId);
      setSelectedMicrophoneIdState(microphoneId);
      await persistSelectedMicrophoneId(microphoneId);
    },
    [persistSelectedMicrophoneId, prepareRecorder, recorder],
  );

  const setSelectedMicrophoneId = useCallback(
    async (microphoneId: string) => {
      try {
        await selectNativeInput(microphoneId);
        setMicrophoneStatus("ready");
      } catch (err) {
        error("Error selecting microphone:", err);
        setMicrophoneStatus("error");
        throw err;
      }
    },
    [selectNativeInput],
  );

  const getMicrophones = useCallback(async (): Promise<Microphone[]> => {
    setIsLoading(true);
    setMicrophoneStatus("initializing");

    try {
      const permissionResponse = await requestRecordingPermissionsAsync();
      const granted = permissionResponse.granted;
      setPermissionGranted(granted);

      if (!granted) {
        setMicrophones([]);
        setIsInitialized(false);
        setMicrophoneStatus("no-permission");
        return [];
      }

      await prepareRecorder();

      const inputs = recorder.getAvailableInputs();
      const formattedMics = inputs.map<Microphone>((input, index) => ({
        id: input.uid,
        label: input.name || input.type || `Microphone ${index + 1}`,
        type: input.type,
        isDefault: index === 0,
      }));

      setMicrophones(formattedMics);

      if (formattedMics.length === 0) {
        setIsInitialized(false);
        setMicrophoneStatus("no-device");
        return [];
      }

      const savedMicrophoneId = await AsyncStorage.getItem(
        SELECTED_MICROPHONE_STORAGE_KEY,
      );
      const currentInputId = await getCurrentInputId();
      const selectedMic =
        (savedMicrophoneId
          ? formattedMics.find((mic) => mic.id === savedMicrophoneId)
          : undefined) ??
        (selectedMicrophoneId
          ? formattedMics.find((mic) => mic.id === selectedMicrophoneId)
          : undefined) ??
        (currentInputId
          ? formattedMics.find((mic) => mic.id === currentInputId)
          : undefined) ??
        formattedMics[0];

      await selectNativeInput(selectedMic.id);
      setIsInitialized(true);
      setMicrophoneStatus("ready");
      return formattedMics;
    } catch (err) {
      error("Error getting microphones:", err);
      setPermissionGranted(null);
      setIsInitialized(false);
      setMicrophoneStatus("error");
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [
    getCurrentInputId,
    prepareRecorder,
    recorder,
    selectNativeInput,
    selectedMicrophoneId,
  ]);

  const initializeMicrophones = useCallback(
    async (force: boolean = false) => {
      if (!force && isInitialized) {
        return;
      }

      log(
        force
          ? "Force refreshing microphones after permission/device change"
          : "Initializing microphones on demand",
      );
      await getMicrophones();
    },
    [getMicrophones, isInitialized],
  );

  const getAudioConstraints = useCallback(() => null, []);
  const selectedMicrophoneLabel = useMemo(() => {
    const selectedMicrophone = microphones.find(
      (microphone) => microphone.id === selectedMicrophoneId,
    );

    return selectedMicrophone?.label ?? "";
  }, [microphones, selectedMicrophoneId]);

  useEffect(() => {
    return () => {
      if (isPreparedRef.current) {
        void setRecordingAudioMode(false).catch(console.error);
      }
    };
  }, []);

  return {
    microphones,
    selectedMicrophoneId,
    selectedMicrophoneLabel,
    isLoading,
    permissionGranted,
    isInitialized,
    microphoneStatus,
    setSelectedMicrophoneId,
    getMicrophones,
    initializeMicrophones,
    getAudioConstraints,
  };
}
