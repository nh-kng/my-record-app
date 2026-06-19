import { useEffect, useRef } from "react";

import {
  RecordingNotification,
  type RecordingNotificationAction,
} from "@/modules/recording-notification";

type UseRecordingNotificationArgs = {
  isActive: boolean;
  isPaused: boolean;
  durationMillis: number;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onCancel: () => void;
};

export function useRecordingNotification({
  isActive,
  isPaused,
  durationMillis,
  onPause,
  onResume,
  onStop,
  onCancel,
}: UseRecordingNotificationArgs) {
  const callbacksRef = useRef({ onPause, onResume, onStop, onCancel });
  callbacksRef.current = { onPause, onResume, onStop, onCancel };

  useEffect(() => {
    if (isActive) {
      RecordingNotification.start(durationMillis);
    } else {
      RecordingNotification.stop();
    }
  }, [isActive]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isActive) {
      return;
    }
    RecordingNotification.setPaused(isPaused, durationMillis);
  }, [isActive, isPaused]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const remove = RecordingNotification.addActionListener(
      (action: RecordingNotificationAction) => {
        const handlers = callbacksRef.current;
        if (action === "TOGGLE_PAUSE") {
          if (isPaused) {
            handlers.onResume();
          } else {
            handlers.onPause();
          }
        } else if (action === "STOP") {
          handlers.onStop();
        } else if (action === "CANCEL") {
          handlers.onCancel();
        }
      },
    );
    return remove;
  }, [isPaused]);
}
