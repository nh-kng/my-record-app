import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useState } from "react";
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

export function useMicrophoneSelection() {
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

  const setSelectedMicrophoneId = useCallback(
    (microphoneId: string) => {
      setSelectedMicrophoneIdState(microphoneId);
      void persistSelectedMicrophoneId(microphoneId);
    },
    [persistSelectedMicrophoneId],
  );

  const getMicrophones = useCallback(async (): Promise<Microphone[]> => {
    setIsLoading(true);
    setMicrophoneStatus("initializing");
    try {
      const savedMicrophoneId = await AsyncStorage.getItem(
        SELECTED_MICROPHONE_STORAGE_KEY,
      );
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setPermissionGranted(true);

      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter((device) => device.kind === "audioinput");

      stream.getTracks().forEach((track) => track.stop());

      const formattedMics = mics.map<Microphone>((mic, index) => {
        const isDefault =
          mic.deviceId === "default" ||
          mic.label.toLowerCase().includes("default") ||
          mic.deviceId === "";

        return {
          id: mic.deviceId,
          label: mic.label || `Microphone ${mic.deviceId.slice(0, 4)}`,
          isDefault: isDefault || index === 0,
        };
      });

      setMicrophones(formattedMics);

      if (formattedMics.length > 0) {
        const defaultMic = formattedMics.find((m) => m.isDefault);
        const savedMic = savedMicrophoneId
          ? formattedMics.find((m) => m.id === savedMicrophoneId)
          : undefined;
        const selectedMic =
          savedMic ??
          formattedMics.find((m) => m.id === selectedMicrophoneId) ??
          defaultMic ??
          formattedMics[0];

        setSelectedMicrophoneIdState(selectedMic.id);
        void persistSelectedMicrophoneId(selectedMic.id);
      }

      const hasDevices = formattedMics.length > 0;
      setIsInitialized(hasDevices);
      setMicrophoneStatus(hasDevices ? "ready" : "no-device");
      return formattedMics;
    } catch (err) {
      error("Error getting microphones:", err);
      const name = (err as any)?.name || "";
      const message = ((err as any)?.message || "") as string;

      if (name === "NotAllowedError" || name === "SecurityError") {
        setPermissionGranted(false);
        setMicrophoneStatus("no-permission");
      } else if (
        name === "NotFoundError" ||
        message.toLowerCase().includes("device")
      ) {
        setPermissionGranted(true);
        setMicrophoneStatus("no-device");
      } else {
        setPermissionGranted(null);
        setMicrophoneStatus("error");
      }
      setIsInitialized(false);
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [persistSelectedMicrophoneId, selectedMicrophoneId]);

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

  useEffect(() => {
    if (!navigator.mediaDevices) {
      return;
    }

    const handleDeviceChange = () => {
      log("Device change detected, refreshing microphones");
      void getMicrophones();
    };

    navigator.mediaDevices.addEventListener("devicechange", handleDeviceChange);

    return () => {
      navigator.mediaDevices.removeEventListener(
        "devicechange",
        handleDeviceChange,
      );
    };
  }, [getMicrophones]);

  useEffect(() => {
    const permissionsApi = (navigator as any)?.permissions;
    if (!permissionsApi?.query) {
      return;
    }

    let permissionStatus: any;

    const handlePermissionChange = () => {
      if (!permissionStatus) return;
      const state = permissionStatus.state;
      if (state === "granted") {
        setPermissionGranted(true);
        setMicrophoneStatus((prev) =>
          prev === "no-permission" ? "initializing" : prev,
        );
        void getMicrophones();
      } else if (state === "denied") {
        setPermissionGranted(false);
        setMicrophoneStatus("no-permission");
      } else {
        setPermissionGranted(null);
      }
    };

    permissionsApi
      .query({ name: "microphone" })
      .then((status: any) => {
        permissionStatus = status;
        handlePermissionChange();
        if (status.addEventListener) {
          status.addEventListener("change", handlePermissionChange);
        } else {
          status.onchange = handlePermissionChange;
        }
      })
      .catch((err: any) => log("Unable to monitor microphone permission", err));

    return () => {
      if (!permissionStatus) return;
      if (permissionStatus.removeEventListener) {
        permissionStatus.removeEventListener("change", handlePermissionChange);
      } else {
        permissionStatus.onchange = null;
      }
    };
  }, [getMicrophones]);

  const getAudioConstraints = useCallback(() => {
    if (!selectedMicrophoneId) return { audio: true, video: false };

    return {
      audio: {
        deviceId: { exact: selectedMicrophoneId },
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    };
  }, [selectedMicrophoneId]);
  const selectedMicrophoneLabel = useMemo(() => {
    const selectedMicrophone = microphones.find(
      (microphone) => microphone.id === selectedMicrophoneId,
    );

    return selectedMicrophone?.label ?? "";
  }, [microphones, selectedMicrophoneId]);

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
