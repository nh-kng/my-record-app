export interface Microphone {
  id: string;
  label: string;
  type?: string;
  isDefault?: boolean;
}

export type MicrophoneStatus =
  | "idle"
  | "initializing"
  | "ready"
  | "no-permission"
  | "no-device"
  | "error";

export const SELECTED_MICROPHONE_STORAGE_KEY = "selected_microphone_input_uid";

