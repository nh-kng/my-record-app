import { useEffect, useRef } from "react";

export type RecordState =
  | "idle"
  | "recording"
  | "paused"
  | "stopping"
  | "completed"
  | "error";

export function useRecordingTimer(
  recordState: RecordState,
  setElapsedMs: React.Dispatch<React.SetStateAction<number>>,
) {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (recordState !== "recording") {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (recordState === "idle") {
        setElapsedMs(0);
      }
      return;
    }

    intervalRef.current = setInterval(() => {
      setElapsedMs((current) => current + 1000);
    }, 1000);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [recordState, setElapsedMs]);
}

export function formatElapsedTime(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
