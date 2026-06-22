# Technical Design

## Ownership

| Concern                             | Current owner                         |
| ----------------------------------- | ------------------------------------- |
| Native and web recorder lifecycle   | `src/hooks/useChunkRecording/`        |
| Shared recording state              | `RecordStateProvider.tsx`             |
| Recorder screen and latest playback | `src/app/recorder.tsx`                |
| Cross-screen controls and timer     | `FloatingRecordingWidget.tsx`         |
| Input discovery and persistence     | `src/hooks/useMicrophoneSelection/`   |
| Android notification bridge         | `src/modules/recording-notification/` |
| Android foreground service          | `android/.../recording/`              |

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

Completed output is represented as an ordered chunk session:

```ts
type RecordingChunk = {
  sequence: number;
  uri: string;
  sizeBytes: number;
  mimeType: string;
  createdAt: number;
  isFinal: boolean;
};

type RecordingSession = {
  id: string;
  chunks: RecordingChunk[];
  playbackUris: string[];
  createdAt: number;
  durationMillis: number;
  totalSizeBytes: number;
};
```

Android emits PCM WAV chunks, iOS emits AAC M4A chunks, and web emits the first
MIME type supported by `MediaRecorder`. Completed sessions play through an
ordered `expo-audio` playlist instead of merging container files.

## Design constraints

- Shared state must live above routed screens so navigation does not end native
  recording.
- Notification, widget, and recorder-screen actions must invoke the same shared
  operations.
- Metering and timers are presentation signals; finalized recorder output is the
  authority for the saved file.
- Native permission or service changes must stay aligned between `app.json` and
  checked-in Android/iOS projects.
