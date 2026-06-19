# Technical Design

## Ownership

| Concern | Current owner |
| --- | --- |
| Native and web recorder lifecycle | `src/hooks/useVoiceRecording/` |
| Shared recording state | `VoiceNotesStateProvider.tsx` |
| Recorder screen and latest playback | `src/app/recorder.tsx` |
| Cross-screen controls and timer | `FloatingRecordingWidget.tsx` |
| Input discovery and persistence | `src/hooks/useMicrophoneSelection/` |
| Android notification bridge | `src/modules/recording-notification/` |
| Android foreground service | `android/.../recording/` |

## State model

```text
idle -> recording -> paused -> recording
  ^         |          |
  |         +----------+-- cancel
  +----------------------- stop -> stopping -> idle + latest audio
```

Only one recorder owns the active session. UI state is derived from recorder
flags, while recording operations pass through a promise queue to prevent races.

## Output contract

Completed output is represented as:

```ts
type RecordedAudio = {
  blob: Blob;
  fileName: string;
  mimeType: string;
};
```

Native platforms wrap the finalized URI with `expo-file-system`'s `File`. Web
fetches the recorder blob URL and revokes it after copying the `Blob`.

## Design constraints

- Shared state must live above routed screens so navigation does not end native
  recording.
- Notification, widget, and recorder-screen actions must invoke the same shared
  operations.
- Metering and timers are presentation signals; finalized recorder output is the
  authority for the saved file.
- Native permission or service changes must stay aligned between `app.json` and
  checked-in Android/iOS projects.

