# Acceptance Criteria

Use physical Android and iOS devices for background and input-routing checks.
Browser checks should cover current Chromium and Safari where available.

## Core scenarios

- **AC-001**: With permission granted, start changes the state to recording and
  elapsed time and metering begin updating.
- **AC-002**: Pause freezes elapsed time and metering; resume continues the same
  session.
- **AC-003**: Stop produces one completed session with at least one playable
  chunk, non-zero total size, and an idle UI state after completion.
- **AC-004**: Cancel returns to idle and does not replace the latest completed
  recording.
- **AC-005**: Repeated rapid control presses do not create two recorders, crash,
  or finalize the same session twice.
- **AC-006**: Denying microphone permission does not start recording and shows a
  recovery path.
- **AC-007**: A completed chunk appears in the recorder screen within one chunk
  interval without stopping the active recording.
- **AC-008**: Stopping emits a final partial chunk and completed chunks play in
  sequence as one logical session.

## Navigation and background

- **AC-010**: Navigating away during recording keeps the session active and
  exposes the global widget.
- **AC-011**: Widget pause, resume, stop, and cancel actions update the recorder
  screen consistently.
- **AC-012**: On Android, backgrounding or locking the device preserves recording
  and shows an ongoing notification whose actions control the active session.
- **AC-013**: On iOS, backgrounding or locking the device preserves recording.
- **AC-014**: Returning to the foreground shows the correct state and elapsed
  time after native background recording.

## Output and devices

- **AC-020**: Native output is mono 16 kHz WAV chunks on Android and
  `audio/mp4` chunks on iOS, using the configured 30-second chunk interval.
- **AC-021**: Web output uses a browser-supported MIME type and matching file
  extension and can be played after stopping.
- **AC-022**: A selected microphone remains selected on the next launch when it
  is still connected; otherwise the app falls back to an available input.
- **AC-023**: Disconnecting the active external input does not leave controls in
  a false recording state.

## Release gate

Run `yarn lint`, then complete AC-001 through AC-008 on every supported platform
and the relevant platform scenarios above before releasing recording changes.
