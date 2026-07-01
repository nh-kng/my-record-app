# Functional Requirements

## Permissions and setup

- **REC-001**: The app must request microphone permission before preparing or
  starting a recorder.
- **REC-002**: A denied permission must leave the recorder idle and show the user
  how to enable access in device settings.
- **REC-003**: Android must request notification permission before starting a
  background-capable recording when that permission is required by the OS.
- **REC-004**: The user may select an available microphone, and the app must
  reuse that selection while the input remains available.

## Recording lifecycle

- **REC-010**: Start must create at most one active recording session.
- **REC-011**: An active session must support pause and resume without creating a
  second logical recording session.
- **REC-012**: Stop must finalize the session and expose one completed
  `RecordingSession` containing ordered chunks, ordered playback URIs, total
  duration, and total size.
- **REC-013**: Cancel must stop the session without exposing the captured audio
  as the latest recording.
- **REC-014**: Recording operations must be serialized so rapid repeated actions
  cannot overlap recorder preparation, pause, resume, stop, or cancel.
- **REC-015**: The audio session must be returned to non-recording mode after
  stop, cancel, startup failure, or recorder teardown.
- **REC-016**: Android must hydrate the latest native recording state and saved
  chunk list when the hook mounts so UI state can recover after backgrounding or
  screen remounts.

## Status and controls

- **REC-020**: The UI must distinguish idle, recording, paused, and stopping
  states and disable or omit actions that do not apply to the current state.
- **REC-021**: Elapsed time must increase only while actively recording and must
  not increase while paused.
- **REC-022**: A normalized audio-level value from `0` to `1` must be shown while
  metering data is available and reset to `0` while inactive or paused.
- **REC-023**: Recording controls must remain available after navigating away
  from the recorder screen through a global widget.
- **REC-024**: Stop and cancel must be distinct actions; only stop keeps output.

## Completed audio

- **REC-030**: Android output must use mono PCM WAV chunks at 16 kHz.
- **REC-031**: iOS output must use chunk files with MIME type `audio/mp4`,
  requested at 44.1 kHz and 64 kbps through the native chunk recorder.
- **REC-032**: Web output must choose a MIME type supported by the browser and
  use a matching container emitted by `MediaRecorder`.
- **REC-033**: Each completed chunk must be independently playable so the app
  can play the session as an ordered playlist without container merging.
- **REC-034**: The latest completed recording must support play and pause.
- **REC-035**: Starting a new recording must replace the previous "latest"
  result only after the new recording stops successfully.
