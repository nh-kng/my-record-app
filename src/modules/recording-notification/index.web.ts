export type RecordingNotificationAction = "TOGGLE_PAUSE" | "STOP" | "CANCEL";

export const RecordingNotification = {
  start(_elapsedAtStartMillis: number) {},
  setPaused(_paused: boolean, _elapsedMillis: number) {},
  stop() {},
  addActionListener(
    _listener: (action: RecordingNotificationAction) => void,
  ): () => void {
    return () => undefined;
  },
};
