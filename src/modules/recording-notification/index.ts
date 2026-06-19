import { NativeEventEmitter, NativeModules, Platform } from "react-native";

export type RecordingNotificationAction = "TOGGLE_PAUSE" | "STOP" | "CANCEL";

type RecordingNotificationNativeModule = {
  start: (elapsedAtStartMillis: number) => void;
  setPaused: (paused: boolean, elapsedMillis: number) => void;
  stop: () => void;
  addListener: (eventName: string) => void;
  removeListeners: (count: number) => void;
};

const ACTION_EVENT = "RecordingNotificationAction";

const nativeModule = (NativeModules.RecordingNotification ??
  null) as RecordingNotificationNativeModule | null;

const emitter =
  Platform.OS === "android" && nativeModule
    ? new NativeEventEmitter(NativeModules.RecordingNotification)
    : null;

const isAction = (value: unknown): value is RecordingNotificationAction =>
  value === "TOGGLE_PAUSE" || value === "STOP" || value === "CANCEL";

export const RecordingNotification = {
  start(elapsedAtStartMillis: number) {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    nativeModule.start(Math.max(0, Math.floor(elapsedAtStartMillis)));
  },

  setPaused(paused: boolean, elapsedMillis: number) {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    nativeModule.setPaused(paused, Math.max(0, Math.floor(elapsedMillis)));
  },

  stop() {
    if (Platform.OS !== "android" || !nativeModule) {
      return;
    }
    nativeModule.stop();
  },

  addActionListener(listener: (action: RecordingNotificationAction) => void) {
    if (!emitter) {
      return () => undefined;
    }
    const subscription = emitter.addListener(ACTION_EVENT, (raw: unknown) => {
      if (isAction(raw)) {
        listener(raw);
      }
    });
    return () => subscription.remove();
  },
};
